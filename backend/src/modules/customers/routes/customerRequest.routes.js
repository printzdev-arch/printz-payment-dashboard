const express = require("express");
const router = express.Router();
const CustomerRequestController = require("../controllers/customerRequest.controller");
const { authenticate } = require("../../../middleware/security/auth.middleware");
const { limitPageActions } = require("../../../middleware/security/pageActions");

// All routes require authentication for staff / branch managers
router.use(authenticate);
router.use(limitPageActions("customer"));

// List customer requests with filters
router.get("/", CustomerRequestController.getCustomerRequests);

// Get single customer request details
router.get("/:id", CustomerRequestController.getCustomerRequestById);

// Update status (UNDER_REVIEW, REJECTED, CANCELLED)
router.patch("/:id/status", CustomerRequestController.updateStatus);

// Convert staged enquiry directly to active Job Order
router.post("/:id/convert-to-job", CustomerRequestController.convertToJobOrder);

module.exports = router;
