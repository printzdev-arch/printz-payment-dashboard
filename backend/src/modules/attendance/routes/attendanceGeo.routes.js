const express = require("express");
const controller = require("../controllers/attendanceGeoCheckin.controller");
const { authenticate } = require("../../../middleware/security/auth.middleware");
const { requirePermission } = require("../../../middleware/security/permission.middleware");
const PERMISSIONS = require("../../../utils/constants/permissions");

/**
 * Staff side of geofenced attendance (mounted at /attendance/geo, before the main /attendance router).
 * Same permission as marking attendance by hand; the controller also checks the branch is one the user may manage.
 */
const router = express.Router();

router.use(authenticate);
router.use(requirePermission(PERMISSIONS.HR.ATTENDANCE_MANAGE, { branchField: "branchId" }));

router.post("/send-links", controller.sendLinks);
router.get("/branch-qr", controller.getBranchQr);
router.post("/branch-qr/reset", controller.resetBranchQr);
router.get("/events", controller.listEvents);

module.exports = router;
