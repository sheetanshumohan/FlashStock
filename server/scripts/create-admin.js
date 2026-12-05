// Creates an admin, or promotes an existing user and resets the password.
// Usage: set ADMIN_EMAIL and ADMIN_PASSWORD, then run: npm run create-admin
const path = require("node:path");
require("dotenv").config({ path: path.resolve(__dirname, "../.env") });

const mongoose = require("mongoose");
const connectDB = require("../src/config/db");
const User = require("../src/models/User");
const { hashPassword } = require("../src/services/password.service");

const main = async () => {
    const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;

    if (!ADMIN_EMAIL || !ADMIN_PASSWORD || ADMIN_PASSWORD.length < 12) {
        throw new Error("Set ADMIN_EMAIL and an ADMIN_PASSWORD of 12+ characters");
    }

    await connectDB();
    await User.findOneAndUpdate(
        { email: ADMIN_EMAIL.toLowerCase() },
        { $set: { passwordHash: await hashPassword(ADMIN_PASSWORD), role: "admin" } },
        { upsert: true, runValidators: true }
    );
    console.log("Admin account is ready");
};

main()
    .catch((error) => {
        console.error(error.message);
        process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
