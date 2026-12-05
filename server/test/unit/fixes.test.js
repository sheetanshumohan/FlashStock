const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const Order = require("../../src/models/Order");
const Reservation = require("../../src/models/Reservation");
const { requireAdminKey } = require("../../src/middleware/adminAuth");
const { releaseReservation } = require("../../src/services/reservation.service");
const { reconcileOrder } = require("../../src/services/order-reconciliation.service");

const callAuth = (header) => {
    const out = { status: null, passed: false };
    const res = {
        status(code) { out.status = code; return this; },
        json() { return this; },
    };
    requireAdminKey({ get: () => header }, res, () => { out.passed = true; });
    return out;
};

test("admin key middleware fails closed and checks the key", () => {
    delete process.env.ADMIN_API_KEY;
    assert.equal(callAuth("anything").status, 503);

    process.env.ADMIN_API_KEY = "test-admin-key-123456";
    assert.equal(callAuth(undefined).status, 401);
    assert.equal(callAuth("wrong").status, 401);
    assert.equal(callAuth("test-admin-key-123456").passed, true);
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
