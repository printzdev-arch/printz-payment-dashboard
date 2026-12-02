const express = require("express");
const router = express.Router();
const jobcardController = require("../controllers/jobcard.controller");
const { authenticate } = require("../../../middleware/security/auth.middleware");

router.use(authenticate);

// Order number preview (YYYYMMDD-XXX)
router.get("/next-order-no", jobcardController.previewOrderNo);

// Master Control CRUD & Bulk Import
router.get("/masters", jobcardController.listMasters);
router.post("/masters", jobcardController.createMaster);
router.post("/masters/import", jobcardController.bulkImportMasters);
router.put("/masters/:id", jobcardController.updateMaster);
router.delete("/masters/:id", jobcardController.deleteMaster);

// Job Card Billing CRUD
router.get("/", jobcardController.listJobCards);
router.post("/", jobcardController.createJobCard);
router.get("/:id", jobcardController.getJobCardById);
router.delete("/:id", jobcardController.deleteJobCard);
router.post("/:id/estimate", jobcardController.submitEstimate);
router.post("/:id/estimate/approve", jobcardController.approveEstimate);
router.post("/:id/estimate/reject", jobcardController.rejectEstimate);

module.exports = router;
