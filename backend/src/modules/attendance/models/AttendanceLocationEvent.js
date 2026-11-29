const mongoose = require("mongoose");

/**
 * The log of every location-based attendance action, accepted or rejected.
 *
 *  CHECK_IN / CHECK_OUT : the day's punches.
 *  GO_OUT / COME_BACK   : the employee says they are leaving the shop (with a reason) and that they are back.
 *                         The admin is messaged for each one.
 *
 * Rejected attempts are kept on purpose: they show who tried from where, and why it was refused.
 * Only the position at the moment of the tap is stored. There is no continuous tracking.
 */
const AttendanceLocationEventSchema = new mongoose.Schema(
  {
    employeeId: { type: mongoose.Schema.Types.ObjectId, ref: "Employee", required: true, index: true },
    branchId: { type: mongoose.Schema.Types.ObjectId, ref: "Branch", required: true, index: true },
    attendanceDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/, index: true },
    action: { type: String, enum: ["CHECK_IN", "CHECK_OUT", "GO_OUT", "COME_BACK"], required: true },
    method: { type: String, enum: ["LINK", "QR", "APP"], required: true },
    result: { type: String, enum: ["ACCEPTED", "REJECTED"], required: true, index: true },
    // INSIDE, OUTSIDE, LOW_ACCURACY, NO_LOCATION, BAD_LOCATION, BRANCH_NOT_CONFIGURED, ALREADY_DONE, NOT_ALLOWED ...
    code: { type: String, default: "" },
    message: { type: String, default: "" },
    time: { type: String, default: "" }, // HH:mm (IST) the action counts for
    lat: { type: Number, default: null },
    lng: { type: Number, default: null },
    accuracyMeters: { type: Number, default: null },
    distanceMeters: { type: Number, default: null },
    radiusMeters: { type: Number, default: null },
    // GO_OUT only
    outReason: { type: String, default: "", trim: true },
    // COME_BACK only: how long they were away
    minutesAway: { type: Number, default: null },
    adminNotified: { type: Boolean, default: false },
    adminNotifyDetail: { type: String, default: "" },
    ipAddress: { type: String, default: "" },
    userAgent: { type: String, default: "" },
  },
  { timestamps: true, versionKey: false, collection: "attendanceLocationEvents" }
);

AttendanceLocationEventSchema.index({ branchId: 1, attendanceDate: 1, createdAt: -1 });
AttendanceLocationEventSchema.index({ employeeId: 1, attendanceDate: 1, createdAt: 1 });

module.exports =
  mongoose.models.AttendanceLocationEvent || mongoose.model("AttendanceLocationEvent", AttendanceLocationEventSchema);
