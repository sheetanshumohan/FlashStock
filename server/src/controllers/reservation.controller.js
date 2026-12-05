const {
    reservationIdParamsSchema,
} = require("../validators/reservation.validators");

const {
    confirmReservation: confirmReservationService,
    releaseReservation: releaseReservationService,
} = require("../services/reservation.service");

const Reservation = require("../models/Reservation");

const parseReservationId = (req, res) => {
    const result = reservationIdParamsSchema.safeParse(
        req.params
    );

    if (!result.success) {
        res.status(400).json({
            success: false,
            message: "Invalid reservation ID",
        });

        return null;
    }

    return result.data.reservationId;
};

const confirmReservation = async (req, res, next) => {
    const reservationId = parseReservationId(req, res);

    if (!reservationId) return;

    try {
        const data = await confirmReservationService(
            reservationId
        );

        return res.status(200).json({
            success: true,
            message: data.replayed
                ? "Reservation was already confirmed"
                : "Reservation confirmed successfully",
            data,
        });
    } catch (error) {
        return next(error);
    }
};

const releaseReservation = async (req, res, next) => {
    const reservationId = parseReservationId(req, res);

    if (!reservationId) return;

    try {
        if (req.user.role !== "admin") {
            const owned = await Reservation.exists({ _id: reservationId, user: req.user.id });

            // 404 avoids revealing other users' reservation IDs.
            if (!owned) {
                return res.status(404).json({ success: false, message: "Reservation not found" });
            }
        }

        const data = await releaseReservationService(
            reservationId
        );

        return res.status(200).json({
            success: true,
            message: data.replayed
                ? "Reservation was already released or expired"
                : "Reservation released successfully",
            data,
        });
    } catch (error) {
        return next(error);
    }
};

module.exports = {
    confirmReservation,
    releaseReservation,
};