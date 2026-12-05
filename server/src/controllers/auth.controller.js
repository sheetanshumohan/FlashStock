const { z } = require("zod");
const User = require("../models/User");
const { hashPassword, verifyPassword } = require("../services/password.service");
const { signToken } = require("../services/token.service");

const credentialsSchema = z.object({
    email: z.email().max(254),
    password: z.string().min(8).max(128),
}).strict();

const invalid = (res) =>
    res.status(400).json({ success: false, message: "Valid email and password (8-128 characters) required" });

// Public registration always creates a customer.
const register = async (req, res, next) => {
    const body = credentialsSchema.safeParse(req.body);
    if (!body.success) return invalid(res);

    try {
        const user = await User.create({
            email: body.data.email,
            passwordHash: await hashPassword(body.data.password),
        });

        return res.status(201).json({
            success: true,
            token: signToken({ id: user._id, role: user.role }),
        });
    } catch (error) {
        if (error.code === 11000) {
            return res.status(409).json({ success: false, message: "Email is already registered" });
        }
        return next(error);
    }
};

const login = async (req, res, next) => {
    const body = credentialsSchema.safeParse(req.body);
    if (!body.success) return invalid(res);

    try {
        const user = await User.findOne({ email: body.data.email.toLowerCase() })
            .select("+passwordHash");

        if (!user || !(await verifyPassword(body.data.password, user.passwordHash))) {
            return res.status(401).json({ success: false, message: "Invalid email or password" });
        }

        return res.status(200).json({
            success: true,
            token: signToken({ id: user._id, role: user.role }),
        });
    } catch (error) {
        return next(error);
    }
};

module.exports = { register, login };
