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

const router = express.Router();

router.post("/", orderWriteLimiter, createOrder);
router.get("/:orderId", orderReadLimiter, getOrder);

module.exports = router;