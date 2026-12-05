const Order = require("../models/Order");
const Reservation = require("../models/Reservation");
const { releaseReservation } = require("./reservation.service");

const STUCK_ORDER_AGE_MS = Math.max(
    60_000,
    Number(process.env.STUCK_ORDER_AGE_MS) || 5 * 60_000
);

// Settles an unfinished order from the state of its reservation.
// Suitable for mock payments only: with a real provider, check the
// payment status with the provider before cancelling or confirming.
const reconcileOrder = async (order) => {
    let reservation = await Reservation.findById(order.reservation).lean();

    if (!reservation) {
        return null;
    }

    if (reservation.status === "pending") {
        if (reservation.expiresAt > new Date()) {
            return null;
        }

        await releaseReservation(reservation._id);
        reservation = await Reservation.findById(order.reservation).lean();
    }

    let updates;

    if (reservation.status === "confirmed") {
        updates = { status: "confirmed", paidAt: new Date(), lastError: "" };
    } else if (["released", "expired"].includes(reservation.status)) {
        updates = {
            status: order.testPaymentOutcome === "failure"
                ? "payment_failed"
                : "cancelled",
            lastError: "Settled by reconciliation",
        };
    } else {
        return null;
    }

    // Skip the write if anything else changed the order meanwhile.
    const result = await Order.updateOne(
        { _id: order._id, status: order.status, updatedAt: order.updatedAt },
        { $set: { ...updates, processingStartedAt: null } }
    );

    return result.modifiedCount === 1 ? updates.status : null;
};

const reconcileStuckOrders = async () => {
    const stuck = await Order.find({
        status: { $in: ["payment_pending", "processing"] },
        updatedAt: { $lte: new Date(Date.now() - STUCK_ORDER_AGE_MS) },
    })
        .select("+testPaymentOutcome")
        .lean();

    for (const order of stuck) {
        try {
            const status = await reconcileOrder(order);

            if (status) {
                console.log(`[reconcile] Order ${order._id} settled as ${status}`);
            }
        } catch (error) {
            console.error(`[reconcile] Order ${order._id} failed:`, error.message);
        }
    }
};

module.exports = {
    reconcileOrder,
    reconcileStuckOrders,
};
