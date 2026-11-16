const express = require("express");
const router = express.Router();
const estimateController = require("../controllers/estimate.controller");
const { authenticate } = require("../../../middleware/security/auth.middleware");
const { limitPageActions } = require("../../../middleware/security/pageActions");

// Routes can be used with or without auth depending on workflow
router.post("/", authenticate, limitPageActions("estimate"), estimateController.createEstimate);
router.get("/", authenticate, limitPageActions("estimate"), estimateController.getEstimates);
router.get("/:id", authenticate, limitPageActions("estimate"), estimateController.getEstimateById);
router.patch("/:id", authenticate, limitPageActions("estimate"), estimateController.updateEstimate);

module.exports = router;
