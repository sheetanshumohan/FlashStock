const express = require("express");

const {
    createOrder,
    getOrder,
} = require("../controllers/order.controller");

const {
    createRateLimiter,
} = require("../middleware/rateLimiter");

const orderWriteLimiter = createRateLimiter({
    windowMs: 60_000,
    max: 30,
    keyPrefix: "flashstock:ratelimit:orders-write",
    failClosed: true,
});

const orderReadLimiter = createRateLimiter({
    windowMs: 60_000,
    max: 120,
    keyPrefix: "flashstock:ratelimit:orders-read",
    failClosed: false,
});

const { requireAuth } = require("../middleware/auth");
const router = express.Router();

router.post("/", orderWriteLimiter, requireAuth, createOrder);
router.get("/:orderId", orderReadLimiter, requireAuth, getOrder);

module.exports = router;