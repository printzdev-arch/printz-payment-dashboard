const mongoose = require("mongoose");
const service = require("../services/attendanceGeoCheckin.service");
const ApiError = require("../../../utils/errors/ApiError");
const { asyncHandler, ResponseHelper } = require("../../../utils");

const meta = (req) => ({ ip: req.ip, userAgent: req.headers["user-agent"] || "" });

// ── Public (no login): the employee's personal link and the branch QR page ──

const getLink = asyncHandler(async (req, res) => {
  const data = await service.getLinkContext(req.params.token);
  return ResponseHelper.success(res, data, "Check-in link is valid");
});

const punchByLink = asyncHandler(async (req, res) => {
  const data = await service.submitByLink(req.params.token, req.body || {}, meta(req));
  return ResponseHelper.success(res, data, data.message);
});

const getQr = asyncHandler(async (req, res) => {
  const data = await service.getQrContext(req.params.qrToken);
  return ResponseHelper.success(res, data, "QR code is valid");
});

const lookupByQr = asyncHandler(async (req, res) => {
  const data = await service.qrLookup(req.params.qrToken, req.body || {});
  return ResponseHelper.success(res, data, "Employee found");
});

const punchByQr = asyncHandler(async (req, res) => {
  const data = await service.submitByQr(req.params.qrToken, req.body || {}, meta(req));
  return ResponseHelper.success(res, data, data.message);
});

// ── Signed-in employee (the mobile app): their own attendance only ──

const getMine = asyncHandler(async (req, res) => {
  const data = await service.getMyContext(req.user);
  return ResponseHelper.success(res, data, "Today's attendance status");
});

const punchMine = asyncHandler(async (req, res) => {
  const data = await service.submitMine(req.user, req.body || {}, meta(req));
  return ResponseHelper.success(res, data, data.message);
});

// ── Staff (signed in): send links, show the branch QR, read the log ──

/** Admins and Super Admins reach every branch; a manager only the branches assigned to them. */
function assertBranchAccess(req, branchId) {
  if (!branchId || !mongoose.Types.ObjectId.isValid(branchId)) throw ApiError.badRequest("Choose a branch.");
  const user = req.user || {};
  const role = String(user.roleCode || user.role || "").toLowerCase();
  const ids = [
    ...((req.authz && req.authz.authorizedBranchIds) || []),
    ...(user.branchIds || []),
    user.branchId,
  ]
    .filter(Boolean)
    .map((b) => (b._id ? b._id : b).toString());
  const all = Boolean(req.authz && req.authz.isSuperAdmin) || role === "super_admin" || role === "internal_admin";
  if (all || ids.includes(String(branchId))) return;
  throw ApiError.forbidden("Access denied: You are not authorized for the specified branch.");
}

const sendLinks = asyncHandler(async (req, res) => {
  const { branchId, employeeIds } = req.body || {};
  assertBranchAccess(req, branchId);
  const data = await service.sendLinks({
    branchId,
    employeeIds,
    createdBy: (req.user && (req.user._id || req.user.id)) || null,
  });
  return ResponseHelper.success(res, data, `Check-in links created for ${data.total} employee(s).`);
});

const getBranchQr = asyncHandler(async (req, res) => {
  assertBranchAccess(req, req.query.branchId);
  const data = await service.getBranchQr(req.query.branchId);
  return ResponseHelper.success(res, data, "Branch QR retrieved");
});

const resetBranchQr = asyncHandler(async (req, res) => {
  const { branchId } = req.body || {};
  assertBranchAccess(req, branchId);
  const data = await service.resetBranchQr(branchId);
  return ResponseHelper.success(res, data, "The old QR code no longer works. Print the new one.");
});

const listEvents = asyncHandler(async (req, res) => {
  assertBranchAccess(req, req.query.branchId);
  const data = await service.listEvents({
    branchId: req.query.branchId,
    date: /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.date || "")) ? req.query.date : undefined,
    result: ["ACCEPTED", "REJECTED"].includes(req.query.result) ? req.query.result : undefined,
    limit: req.query.limit,
  });
  return ResponseHelper.success(res, data, "Location log retrieved");
});

module.exports = { getMine, punchMine, getLink, punchByLink, getQr, lookupByQr, punchByQr, sendLinks, getBranchQr, resetBranchQr, listEvents };
