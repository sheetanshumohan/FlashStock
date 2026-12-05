const path = require("node:path");
require("dotenv").config({ path: path.resolve(__dirname, "../../.env") });
process.env.JWT_SECRET ||= "integration-test-secret-0123456789abcdef";
process.env.PAYMENT_MODE = "mock";
process.env.NODE_ENV = "test";

const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const app = require("../../src/app");
const { connectRedis, redisClient } = require("../../src/config/redis");
const User = require("../../src/models/User");
const Product = require("../../src/models/Product");
const Reservation = require("../../src/models/Reservation");
const Order = require("../../src/models/Order");
const OutboxEvent = require("../../src/models/OutboxEvent");
const { signToken } = require("../../src/services/token.service");
const { releaseReservation } = require("../../src/services/reservation.service");

const run = `${process.pid}-${Date.now()}`;
const emails = [`a-${run}@test.dev`, `b-${run}@test.dev`];
let server;
let base;
let adminToken;
let alice;
let bob;
let productId;

const call = async (method, url, { token, body, key } = {}) => {
    const response = await fetch(base + url, {
        method,
        headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
            ...(key ? { "Idempotency-Key": key } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
    });
    return { status: response.status, body: await response.json() };
};

const clearRateLimits = async () => {
    for await (const keys of redisClient.scanIterator({ MATCH: "flashstock:ratelimit:*" })) {
        for (const key of [keys].flat()) await redisClient.del(key);
    }
};

const reserve = async (token, key) => {
    const result = await call("POST", `/api/products/${productId}/reservations`, {
        token, key, body: { quantity: 1 },
    });
    assert.equal(result.status, 201);
    return result.body.result.reservation.id;
};

test.before(async () => {
    await mongoose.connect(process.env.MONGO_URI, { dbName: "flashstock_test" });
    assert.equal(mongoose.connection.db.databaseName, "flashstock_test");
    await Promise.all([User, Product, Reservation, Order, OutboxEvent].map((m) => m.init()));
    await connectRedis();
    await clearRateLimits();
    server = app.listen(0);
    base = `http://127.0.0.1:${server.address().port}`;
    adminToken = signToken({ id: new mongoose.Types.ObjectId(), role: "admin" });
});

test.after(async () => {
    if (productId) {
        const reservations = await Reservation.find({ product: productId }).distinct("_id");
        const orders = await Order.find({ product: productId }).distinct("_id");
        await OutboxEvent.deleteMany({ aggregateId: { $in: [...reservations, ...orders] } });
        await Order.deleteMany({ product: productId });
        await Reservation.deleteMany({ product: productId });
        await Product.deleteOne({ _id: productId });
    }
    await User.deleteMany({ email: { $in: emails } });
    server?.close();
    if (redisClient.isOpen) {
        await clearRateLimits();
        await redisClient.quit();
    }
    await mongoose.disconnect();
});

test("register and login", async () => {
    const credentials = { email: emails[0], password: "password-123" };
    const first = await call("POST", "/api/auth/register", { body: credentials });
    assert.equal(first.status, 201);
    alice = first.body.token;
    assert.equal((await call("POST", "/api/auth/register", { body: credentials })).status, 409);
    assert.equal((await call("POST", "/api/auth/login", { body: credentials })).status, 200);
    assert.equal((await call("POST", "/api/auth/login", {
        body: { ...credentials, password: "wrong-password" },
    })).status, 401);
    assert.equal((await call("POST", "/api/auth/register", {
        body: { ...credentials, email: emails[1], role: "admin" },
    })).status, 400);
    bob = (await call("POST", "/api/auth/register", {
        body: { email: emails[1], password: "password-123" },
    })).body.token;
});

test("only admins create products", async () => {
    const body = { name: "API Test", sku: `API_${Date.now()}`, price: 100, initialStock: 5 };
    assert.equal((await call("POST", "/api/products", { body })).status, 401);
    assert.equal((await call("POST", "/api/products", { body, token: alice })).status, 403);
    const created = await call("POST", "/api/products", { body, token: adminToken });
    assert.equal(created.status, 201);
    productId = created.body.data._id;
});

test("users cannot act on each other's reservations or orders", async () => {
    const id = await reserve(alice, `api-res-${run}`);

    const stolenKey = await call("POST", `/api/products/${productId}/reservations`, {
        token: bob, key: `api-res-${run}`, body: { quantity: 1 },
    });
    assert.equal(stolenKey.status, 409);
    assert.equal((await call("POST", `/api/reservations/${id}/release`, { token: bob })).status, 404);
    assert.equal((await call("POST", `/api/reservations/${id}/confirm`, { token: alice })).status, 403);
    assert.equal((await call("POST", "/api/orders", {
        token: bob, key: `api-bob-${run}`, body: { reservationId: id },
    })).status, 404);

    const order = await call("POST", "/api/orders", {
        token: alice, key: `api-order-${run}`, body: { reservationId: id },
    });
    assert.equal(order.status, 202);
    const orderUrl = `/api/orders/${order.body.data.order.id}`;
    assert.equal((await call("GET", orderUrl, { token: bob })).status, 404);
    assert.equal((await call("GET", orderUrl, { token: alice })).status, 200);
});

test("expiry leaves a confirmed reservation sold", async () => {
    const id = await reserve(alice, `api-expiry-${run}`);
    assert.equal((await call("POST", `/api/reservations/${id}/confirm`, { token: adminToken })).status, 200);

    const before = await Product.findById(productId).lean();
    const result = await releaseReservation(id, { ignoreConfirmed: true });
    const after = await Product.findById(productId).lean();

    assert.equal(result.replayed, true);
    assert.equal(after.soldStock, before.soldStock);
    assert.equal(after.availableStock, before.availableStock);
});
