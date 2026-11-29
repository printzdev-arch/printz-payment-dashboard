const PublicDesignApprovalService = require("../services/publicDesignApproval.service");
const { PublicApprovalDecisionDto } = require("../models/PublicDesignApprovalDto");
const { asyncHandler, ResponseHelper } = require("../../../utils");
const storage = require("../../../utils/storage");

/**
 * Public endpoint to fetch safe design sample preview
 */
const getPreview = asyncHandler(async (req, res) => {
  const result = await PublicDesignApprovalService.getPreview(req.params.token);
  return ResponseHelper.success(
    res,
    result,
    "Design sample preview retrieved successfully"
  );
});

/**
 * Public endpoint to safely stream sample artwork
 */
const getArtwork = asyncHandler(async (req, res) => {
  const { file, mimeType } = await PublicDesignApprovalService.getArtworkFile(
    req.params.token
  );
  res.setHeader("Content-Type", mimeType || "image/png");
  res.setHeader("Cache-Control", "public, max-age=3600");
  return storage.sendFile(res, file);
});

/**
 * Public endpoint to record customer approval / revision decision
 */
const submitDecision = asyncHandler(async (req, res) => {
  const decisionDto = PublicApprovalDecisionDto.fromRequest(req);
  const result = await PublicDesignApprovalService.processDecision(
    req.params.token,
    decisionDto,
    {
      ip: req.ip,
      userAgent: req.headers["user-agent"] || "",
    }
  );

  return ResponseHelper.success(res, result, result.message);
});

module.exports = {
  getPreview,
  getArtwork,
  submitDecision,
};
