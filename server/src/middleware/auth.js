const { verifyToken } = require("../services/token.service");

const requireAuth = (req, res, next) => {
    const [scheme, token] = (req.get("Authorization") || "").split(" ");

    try {
        const payload = scheme === "Bearer" && token ? verifyToken(token) : null;

        if (!payload) {
            return res.status(401).json({ success: false, message: "Authentication required" });
        }

        req.user = { id: payload.sub, role: payload.role };
        return next();
    } catch (error) {
        return next(error);
    }
};

const requireAdmin = (req, res, next) => {
    if (req.user?.role !== "admin") {
        return res.status(403).json({ success: false, message: "Admin access required" });
    }

    return next();
};

module.exports = { requireAuth, requireAdmin };
