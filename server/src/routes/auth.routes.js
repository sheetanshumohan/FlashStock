const express = require("express");
const { register, login } = require("../controllers/auth.controller");
const { createRateLimiter } = require("../middleware/rateLimiter");

const authLimiter = createRateLimiter({
    windowMs: 60_000,
    max: 10,
    keyPrefix: "flashstock:ratelimit:auth",
    failClosed: true,
});

const router = express.Router();

router.post("/register", authLimiter, register);
router.post("/login", authLimiter, login);

module.exports = router;
