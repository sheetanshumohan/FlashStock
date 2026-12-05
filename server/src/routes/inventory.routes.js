const express = require("express");

const {
    createReservation,
} = require("../controllers/inventory.controller");

const {
    createRateLimiter,
} = require("../middleware/rateLimiter");

const { requireAuth } = require("../middleware/auth");
const reservationLimiter = createRateLimiter({
    windowMs: 60_000,
    max: Number(process.env.RESERVATION_RATE_LIMIT_MAX || 30),
    keyPrefix: "flashstock:ratelimit:reservations",
    failClosed: true,
});
const router = express.Router();

router.post(
    "/:productId/reservations",
    reservationLimiter,
    requireAuth,
    createReservation
);

module.exports = router;