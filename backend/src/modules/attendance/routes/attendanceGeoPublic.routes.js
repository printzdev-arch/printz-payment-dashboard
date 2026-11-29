const express = require("express");
const rateLimit = require("express-rate-limit");
const controller = require("../controllers/attendanceGeoCheckin.controller");

/**
 * Public check-in endpoints (mounted at /public/attendance). No login: the secret in the link, or the branch QR plus
 * the employee's code and mobile, is the credential. Every punch is still checked against the branch geofence.
 *
 * The limits are per IP and generous on purpose: a whole shop sits behind one Wi-Fi address.
 */
const limiter = (max, message) =>
  rateLimit({
    windowMs: 15 * 60 * 1000,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, message, code: "TOO_MANY_REQUESTS" },
  });

const readLimiter = limiter(300, "Too many requests. Please wait a few minutes and try again.");
const punchLimiter = limiter(200, "Too many attendance attempts from this network. Please wait a few minutes.");
const lookupLimiter = limiter(60, "Too many attempts. Please wait a few minutes.");

const router = express.Router();

router.get("/link/:token", readLimiter, controller.getLink);
router.post("/link/:token/punch", punchLimiter, controller.punchByLink);

router.get("/qr/:qrToken", readLimiter, controller.getQr);
router.post("/qr/:qrToken/lookup", lookupLimiter, controller.lookupByQr);
router.post("/qr/:qrToken/punch", punchLimiter, controller.punchByQr);

module.exports = router;
