const crypto = require("node:crypto");

const MIN_KEY_LENGTH = 16;

const digest = (value) =>
    crypto.createHash("sha256").update(value).digest();

// Protects operator-only endpoints. Fails closed when not configured.
const requireAdminKey = (req, res, next) => {
    const expected = process.env.ADMIN_API_KEY || "";

    if (expected.length < MIN_KEY_LENGTH) {
        return res.status(503).json({
            success: false,
            message: "Admin access is not configured",
        });
    }

    const provided = req.get("X-Admin-Key") || "";

    if (!crypto.timingSafeEqual(digest(provided), digest(expected))) {
        return res.status(401).json({
            success: false,
            message: "A valid X-Admin-Key header is required",
        });
    }

    return next();
};

module.exports = {
    requireAdminKey,
};
