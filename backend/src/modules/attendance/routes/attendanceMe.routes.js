const express = require("express");
const rateLimit = require("express-rate-limit");
const controller = require("../controllers/attendanceGeoCheckin.controller");
const { authenticate } = require("../../../middleware/security/auth.middleware");

/**
 * The signed-in employee's own attendance (mounted at /attendance/me, before the main /attendance router).
 * Used by the mobile app. Any signed-in account linked to an employee may use it, for that employee only: the employee
 * comes from the login, never from the request.
 */
const router = express.Router();

router.use(authenticate);
router.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, message: "Too many attempts. Please wait a few minutes.", code: "TOO_MANY_REQUESTS" },
  })
);

router.get("/today", controller.getMine);
router.post("/punch", controller.punchMine);

module.exports = router;
