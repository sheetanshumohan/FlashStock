const crypto = require("node:crypto");

// Minimal HS256 JSON Web Tokens using Node's crypto module.
const TOKEN_TTL_SECONDS = 60 * 60;
const HEADER = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");

const getSecret = () => {
    const secret = process.env.JWT_SECRET || "";

    if (secret.length < 32) {
        const error = new Error("JWT_SECRET must be at least 32 characters");
        error.statusCode = 503;
        throw error;
    }

    return secret;
};

const hmac = (data) =>
    crypto.createHmac("sha256", getSecret()).update(data).digest("base64url");

const signToken = ({ id, role }, ttlSeconds = TOKEN_TTL_SECONDS) => {
    const now = Math.floor(Date.now() / 1000);
    const body = Buffer.from(
        JSON.stringify({ sub: String(id), role, iat: now, exp: now + ttlSeconds })
    ).toString("base64url");

    return `${HEADER}.${body}.${hmac(`${HEADER}.${body}`)}`;
};

// Returns the payload, or null for any invalid or expired token.
const verifyToken = (token) => {
    const parts = String(token).split(".");

    // Only the exact header issued here is accepted.
    if (parts.length !== 3 || parts[0] !== HEADER) {
        return null;
    }

    const expected = Buffer.from(hmac(`${parts[0]}.${parts[1]}`));
    const actual = Buffer.from(parts[2]);

    if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
        return null;
    }

    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString());

    return payload.exp > Math.floor(Date.now() / 1000) ? payload : null;
};

module.exports = { signToken, verifyToken };
