const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const Order = require("../../src/models/Order");
const Reservation = require("../../src/models/Reservation");
const { requireAuth, requireAdmin } = require("../../src/middleware/auth");
const { signToken, verifyToken } = require("../../src/services/token.service");
const { hashPassword, verifyPassword } = require("../../src/services/password.service");
const { releaseReservation } = require("../../src/services/reservation.service");
const { reconcileOrder } = require("../../src/services/order-reconciliation.service");

const callMiddleware = (middleware, req) => {
    const out = { status: null, passed: false };
    const res = {
        status(code) { out.status = code; return this; },
        json() { return this; },
    };
    middleware(req, res, () => { out.passed = true; });
    return out;
};

const bearer = (token) => ({ get: () => (token ? `Bearer ${token}` : undefined) });

test("tokens are verified, and tampered or expired ones rejected", () => {
    process.env.JWT_SECRET = "unit-test-secret-0123456789-abcdefgh";
    const token = signToken({ id: "u1", role: "customer" });
    assert.equal(verifyToken(token).sub, "u1");

    const [header, , signature] = token.split(".");
    const forged = Buffer.from(JSON.stringify({ sub: "u1", role: "admin", exp: 9999999999 }))
        .toString("base64url");
    assert.equal(verifyToken(`${header}.${forged}.${signature}`), null);
    assert.equal(verifyToken(signToken({ id: "u1", role: "customer" }, -1)), null);
    assert.equal(verifyToken("not-a-token"), null);
});

test("auth middleware enforces login and admin role", () => {
    assert.equal(callMiddleware(requireAuth, bearer()).status, 401);

    const req = bearer(signToken({ id: "u1", role: "customer" }));
    assert.equal(callMiddleware(requireAuth, req).passed, true);
    assert.equal(callMiddleware(requireAdmin, req).status, 403);
});

test("passwords are salted and verified", async () => {
    const first = await hashPassword("correct-horse-battery");
    assert.notEqual(first, await hashPassword("correct-horse-battery"));
    assert.equal(await verifyPassword("correct-horse-battery", first), true);
    assert.equal(await verifyPassword("wrong-password", first), false);
});

const stubSession = (t) => {
    t.mock.method(mongoose, "startSession", async () => ({
        withTransaction: async (fn) => fn(),
        endSession: async () => {},
    }));
};

test("expiry treats a confirmed reservation as done", async (t) => {
    stubSession(t);
    const Product = require("../../src/models/Product");
    const reservation = { _id: "r1", product: "p1", status: "confirmed", quantity: 1 };
    t.mock.method(Reservation, "findById", () => ({ session: async () => reservation }));
    t.mock.method(Product, "findById", () => ({
        session: async () => ({ availableStock: 4, reservedStock: 0, soldStock: 1 }),
    }));
    const update = t.mock.method(Product, "findOneAndUpdate", async () => null);

    const result = await releaseReservation("r1", { ignoreConfirmed: true });

    assert.equal(result.replayed, true);
    assert.equal(update.mock.callCount(), 0);
    await assert.rejects(releaseReservation("r1"), { statusCode: 409 });
});

test("reconciliation settles an order from its reservation", async (t) => {
    let reservation;
    t.mock.method(Reservation, "findById", () => ({ lean: async () => reservation }));
    t.mock.method(Order, "updateOne", async () => ({ modifiedCount: 1 }));
    const order = { _id: "o1", reservation: "r1", status: "payment_pending" };

    reservation = { status: "confirmed" };
    assert.equal(await reconcileOrder(order), "confirmed");

    reservation = { status: "expired" };
    assert.equal(await reconcileOrder(order), "cancelled");
    assert.equal(
        await reconcileOrder({ ...order, testPaymentOutcome: "failure" }),
        "payment_failed"
    );

    reservation = { status: "pending", expiresAt: new Date(Date.now() + 60000) };
    assert.equal(await reconcileOrder(order), null);
});
