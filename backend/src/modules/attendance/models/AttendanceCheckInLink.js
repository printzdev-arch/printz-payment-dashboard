const mongoose = require("mongoose");

/**
 * One personal check-in link for one employee for one day.
 * The link carries a random token; only its SHA-256 hash is stored, so a database leak does not leak working links.
 * The same link covers the whole day: check-in, going out, coming back, and check-out.
 */
const AttendanceCheckInLinkSchema = new mongoose.Schema(
  {
    tokenHash: { type: String, required: true, unique: true, index: true },
    employeeId: { type: mongoose.Schema.Types.ObjectId, ref: "Employee", required: true, index: true },
    branchId: { type: mongoose.Schema.Types.ObjectId, ref: "Branch", required: true, index: true },
    attendanceDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/, index: true },
    expiresAt: { type: Date, required: true },
    status: { type: String, enum: ["ACTIVE", "REVOKED"], default: "ACTIVE", index: true },
    lastUsedAt: { type: Date, default: null },
    createdBy: { type: mongoose.Schema.Types.Mixed, default: null },
    // Sending
    mobile: { type: String, default: "" },
    whatsappStatus: { type: String, enum: ["PENDING", "SENT", "FAILED", "MOCK", "NOT_SENT"], default: "NOT_SENT" },
    whatsappProvider: { type: String, default: "" },
    whatsappMessageId: { type: String, default: null },
    whatsappError: { type: String, default: null },
    sentAt: { type: Date, default: null },
  },
  { timestamps: true, versionKey: false, collection: "attendanceCheckInLinks" }
);

// One live link per employee per day: sending again replaces the old one
AttendanceCheckInLinkSchema.index({ employeeId: 1, attendanceDate: 1, status: 1 });
// Expired links are removed by MongoDB itself a day after they stop working
AttendanceCheckInLinkSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 24 * 60 * 60 });

module.exports =
  mongoose.models.AttendanceCheckInLink || mongoose.model("AttendanceCheckInLink", AttendanceCheckInLinkSchema);
