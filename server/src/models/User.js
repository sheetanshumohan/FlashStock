const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
    {
        email: { type: String, required: true, unique: true, trim: true, lowercase: true },
        passwordHash: { type: String, required: true, select: false },
        role: { type: String, enum: ["customer", "admin"], default: "customer" },
    },
    { timestamps: true }
);

module.exports = mongoose.model("User", userSchema);
