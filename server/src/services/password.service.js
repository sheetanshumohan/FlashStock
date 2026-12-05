const crypto = require("node:crypto");
const { promisify } = require("node:util");

const scrypt = promisify(crypto.scrypt);
const KEY_LENGTH = 64;

const hashPassword = async (password) => {
    const salt = crypto.randomBytes(16).toString("hex");
    const key = await scrypt(password, salt, KEY_LENGTH);

    return `${salt}:${key.toString("hex")}`;
};

const verifyPassword = async (password, stored) => {
    const [salt, hash] = stored.split(":");
    const key = await scrypt(password, salt, KEY_LENGTH);

    return crypto.timingSafeEqual(key, Buffer.from(hash, "hex"));
};

module.exports = { hashPassword, verifyPassword };
