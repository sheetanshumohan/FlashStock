const express = require("express");

const {
    confirmReservation,
    releaseReservation,
} = require("../controllers/reservation.controller");

const {
    createRateLimiter,
} = require("../middleware/rateLimiter");

const reservationActionLimiter = createRateLimiter({
    windowMs: 60_000,
    max: 30,
    keyPrefix: "flashstock:ratelimit:reservation-actions",
    failClosed: true,
});
const { requireAuth, requireAdmin } = require("../middleware/auth");
const router = express.Router();

router.post("/:reservationId/confirm", reservationActionLimiter, requireAuth, requireAdmin, confirmReservation);
router.post("/:reservationId/release", reservationActionLimiter, requireAuth, releaseReservation);

module.exports = router;