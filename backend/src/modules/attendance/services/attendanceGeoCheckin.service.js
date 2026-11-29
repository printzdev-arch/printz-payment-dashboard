const crypto = require("crypto");
const mongoose = require("mongoose");
const Employee = require("../../employees/models/Employee");
const Branch = require("../../branches/models/Branch");
const DailyAttendance = require("../models/DailyAttendance");
const AttendanceCheckInLink = require("../models/AttendanceCheckInLink");
const AttendanceLocationEvent = require("../models/AttendanceLocationEvent");
const dailyAttendanceService = require("./dailyAttendance.service");
const attendanceDateUtils = require("../../../utils/helpers/attendanceDateUtils");
const geo = require("../../../utils/helpers/geo.util");
const messenger = require("../../../utils/integrations/attendanceMessenger");
const ApiError = require("../../../utils/errors/ApiError");

/**
 * Geofenced attendance: the employee marks attendance from a personal WhatsApp link or from the branch QR code, and the
 * server accepts it only when the phone is inside the branch's geofence.
 *
 * Both entry points end in `_act`, which does the same checks in the same order:
 *   who is it -> which branch applies today -> is the action allowed now -> where is the phone -> record + log + alert.
 */

// ── configuration ───────────────────────────────────────────────────────────

const config = () => ({
  maxAccuracyMeters: Number(process.env.ATTENDANCE_MAX_GPS_ACCURACY_M) || geo.DEFAULT_MAX_ACCURACY_M,
  qrRotateMinutes: Math.max(0, Number(process.env.ATTENDANCE_QR_ROTATE_MINUTES) || 0), // 0 = fixed printed poster
  // How far from the last location fix an out-of-date reading may be; the browser's own timestamp is not trusted
  publicBaseUrl: String(
    process.env.ATTENDANCE_PUBLIC_URL ||
      process.env.APP_URL ||
      (process.env.CLIENT_URL ? process.env.CLIENT_URL.split(",")[0] : "") ||
      "http://localhost:5173"
  ).replace(/\/+$/, ""),
  adminAlertNumbers: String(process.env.ATTENDANCE_ADMIN_ALERT_NUMBERS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
});

const qrSecret = () =>
  process.env.ATTENDANCE_QR_SECRET ||
  process.env.JWT_ACCESS_SECRET ||
  process.env.JWT_SECRET ||
  "printz_default_access_secret_2026";

const sha256 = (s) => crypto.createHash("sha256").update(s).digest("hex");
const idStr = (v) => (v && v._id ? v._id : v || "").toString();

// ── tokens ──────────────────────────────────────────────────────────────────

/** A personal link token: 32 random bytes, shown once in the link, stored only as a hash. */
const newLinkToken = () => crypto.randomBytes(32).toString("base64url");

/**
 * The branch QR token: branchId . version . window . signature.
 * `window` is 0 for a fixed printed poster, or the current time slot when ATTENDANCE_QR_ROTATE_MINUTES is set
 * (a screen at the counter that refreshes itself; a photo of it stops working after a few minutes).
 */
function qrWindow(now = Date.now()) {
  const minutes = config().qrRotateMinutes;
  return minutes ? Math.floor(now / (minutes * 60 * 1000)) : 0;
}
function signQr(branchId, version, win) {
  return crypto.createHmac("sha256", qrSecret()).update(`qr|${branchId}|${version}|${win}`).digest("base64url").slice(0, 22);
}
function makeQrToken(branch, now = Date.now()) {
  const version = branch.attendanceQrVersion || 1;
  const win = qrWindow(now);
  return `${idStr(branch._id)}.${version}.${win}.${signQr(idStr(branch._id), version, win)}`;
}
async function verifyQrToken(token, now = Date.now()) {
  const parts = String(token || "").split(".");
  const invalid = () => ApiError.badRequest("This QR code is not valid. Ask your manager for the current branch QR code.");
  if (parts.length !== 4) throw invalid();
  const [branchId, versionStr, winStr, sig] = parts;
  if (!mongoose.Types.ObjectId.isValid(branchId)) throw invalid();
  const version = Number(versionStr);
  const win = Number(winStr);
  const expected = signQr(branchId, version, win);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) throw invalid();

  const minutes = config().qrRotateMinutes;
  if (minutes) {
    const current = qrWindow(now);
    if (win !== current && win !== current - 1) {
      throw ApiError.badRequest("This QR code has expired. Scan the code on the counter screen again.");
    }
  } else if (win !== 0) {
    throw invalid();
  }
  const branch = await Branch.findById(branchId);
  if (!branch) throw invalid();
  if ((branch.attendanceQrVersion || 1) !== version) {
    throw ApiError.badRequest("This QR code has been replaced. Ask your manager for the new one.");
  }
  return branch;
}

// ── small helpers ───────────────────────────────────────────────────────────

/** The end of the attendance day in IST, as a Date (a link works until then plus a few hours for late check-outs). */
function endOfDayLinkExpiry(attendanceDate) {
  const [y, m, d] = attendanceDate.split("-").map(Number);
  // 23:59 IST = 18:29 UTC; give 6 hours more for people who check out after midnight
  return new Date(Date.UTC(y, m - 1, d, 18, 29, 0) + 6 * 60 * 60 * 1000);
}

const minutesOf = (hhmm) => {
  const [h, m] = String(hhmm).split(":").map(Number);
  return h * 60 + m;
};

const clientMeta = (meta = {}) => ({
  ipAddress: String(meta.ip || "").slice(0, 64),
  userAgent: String(meta.userAgent || "").slice(0, 300),
});

const publicEmployee = (e) => ({ name: e.name, employeeCode: e.employeeCode });

/** The branch attendance counts at for this employee today (a temporary shift moves it). */
async function resolveBranchForToday(employee, attendanceDate) {
  const { branchId } = await dailyAttendanceService._assertAndResolveEffectiveBranch(employee, null, attendanceDate);
  const branch = await Branch.findById(idStr(branchId));
  if (!branch) throw ApiError.badRequest("The employee's branch could not be found.");
  return branch;
}

async function assertEmployeeCanPunch(employee) {
  if (!employee) throw ApiError.notFound("Employee not found.");
  if (employee.isActive === false || ["INACTIVE", "LEFT"].includes(employee.employmentStatus)) {
    throw ApiError.forbidden("This employee is not active, so attendance cannot be marked.");
  }
}

/** What the employee can do right now, from today's record and today's out/back events. */
async function todayState(employeeId, attendanceDate) {
  // DailyAttendance.employeeId is untyped: records hold either a string or an ObjectId, so match both
  const [record, events] = await Promise.all([
    DailyAttendance.findOne({ employeeId: dailyAttendanceService._toIdFilter(employeeId), attendanceDate }).lean(),
    AttendanceLocationEvent.find({
      employeeId,
      attendanceDate,
      result: "ACCEPTED",
      action: { $in: ["GO_OUT", "COME_BACK"] },
    })
      .sort({ createdAt: 1 })
      .lean(),
  ]);
  const last = events[events.length - 1];
  const isOut = Boolean(last && last.action === "GO_OUT");
  const checkedIn = Boolean(record && record.checkIn);
  const checkedOut = Boolean(record && record.checkOut);
  let next = [];
  if (!checkedIn) next = ["CHECK_IN"];
  else if (checkedOut) next = [];
  else if (isOut) next = ["COME_BACK"];
  else next = ["GO_OUT", "CHECK_OUT"];
  return {
    checkIn: record ? record.checkIn : null,
    checkOut: record ? record.checkOut : null,
    isOut,
    outSince: isOut ? last.time : null,
    outReason: isOut ? last.outReason : "",
    allowedActions: next,
  };
}

// ── admin alerts ────────────────────────────────────────────────────────────

/**
 * Who hears about going out / coming back: the numbers in ATTENDANCE_ADMIN_ALERT_NUMBERS (comma separated), plus the
 * mobile of every active admin-type employee of the branch. Messaging problems are recorded, never raised.
 */
async function adminRecipients(branchId) {
  const cfg = config();
  const set = new Set(cfg.adminAlertNumbers);
  try {
    const admins = await Employee.find({
      isActive: { $ne: false },
      branchId: { $in: [idStr(branchId), new mongoose.Types.ObjectId(idStr(branchId))] },
      employeeCode: { $exists: true },
    })
      .populate({ path: "roleId", select: "code name" })
      .select("mobile roleId")
      .lean();
    admins.forEach((e) => {
      const role = String((e.roleId && (e.roleId.code || e.roleId.name)) || "").toUpperCase();
      if (/(^|_)(ADMIN|MANAGER)$/.test(role.replace(/\s+/g, "_")) && e.mobile) set.add(e.mobile);
    });
  } catch (_) {
    /* the alert list is best effort */
  }
  return Array.from(set);
}

async function alertAdmins({ employee, branch, event, time, eventDoc }) {
  const text = `${employee.name} (${employee.employeeCode}) at ${branch.name}: ${event} at ${time}.`;
  const recipients = await adminRecipients(branch._id);
  if (!recipients.length) {
    eventDoc.adminNotifyDetail = "No admin or manager mobile number is set for this branch.";
    await eventDoc.save();
    return;
  }
  const results = await Promise.all(
    recipients.map((to) =>
      messenger.sendAdminAlert({ to, text, employeeName: employee.name, branchName: branch.name, event, time })
    )
  );
  eventDoc.adminNotified = results.some((r) => r.status === "SENT" || r.status === "MOCK");
  eventDoc.adminNotifyDetail = results.map((r) => (r.error ? `${r.status}: ${r.error}` : r.status)).join("; ").slice(0, 400);
  await eventDoc.save();
}

// ── the one place every punch goes through ─────────────────────────────────

const ACTION_LABEL = {
  CHECK_IN: "checked in",
  CHECK_OUT: "checked out",
  GO_OUT: "left the shop",
  COME_BACK: "is back in the shop",
};

/**
 * @param {object} p
 * @param {object} p.employee   Mongoose employee document, already identified
 * @param {object} p.branch     the branch the geofence is measured against (today's branch for this employee)
 * @param {"CHECK_IN"|"CHECK_OUT"|"GO_OUT"|"COME_BACK"} p.action
 * @param {"LINK"|"QR"|"APP"} p.method
 * @param {{lat,lng,accuracy}} p.position  what the phone reported
 * @param {string} [p.reason]   why they are going out (GO_OUT)
 * @param {object} [p.meta]     { ip, userAgent }
 * @returns {Promise<{ok:true,...}>} throws ApiError.badRequest (with details.code) when refused
 */
async function _act({ employee, branch, action, method, position, reason = "", meta }) {
  await assertEmployeeCanPunch(employee);
  const attendanceDate = attendanceDateUtils.getCurrentDateIST();
  const time = attendanceDateUtils.getCurrentTimeIST();
  const state = await todayState(employee._id, attendanceDate);

  const base = {
    employeeId: employee._id,
    branchId: branch._id,
    attendanceDate,
    action,
    method,
    time,
    lat: Number.isFinite(position.lat) ? position.lat : null,
    lng: Number.isFinite(position.lng) ? position.lng : null,
    accuracyMeters: Number.isFinite(position.accuracy) ? Math.round(position.accuracy) : null,
    outReason: action === "GO_OUT" ? reason : "",
    ...clientMeta(meta),
  };

  const refuse = async (code, message, extra = {}) => {
    await AttendanceLocationEvent.create({ ...base, result: "REJECTED", code, message, ...extra });
    throw ApiError.badRequest(message, { code, ...extra });
  };

  // 1. Is this action allowed at this moment?
  if (!state.allowedActions.includes(action)) {
    const why =
      action === "CHECK_IN" ? `You already checked in today at ${state.checkIn}.`
      : state.checkOut ? `You already checked out today at ${state.checkOut}.`
      : action === "CHECK_OUT" && !state.checkIn ? "You have not checked in yet."
      : action === "CHECK_OUT" && state.isOut ? "You are marked as out of the shop. Tap \"I'm back\" first."
      : action === "GO_OUT" && state.isOut ? `You already left the shop at ${state.outSince}.`
      : action === "GO_OUT" && !state.checkIn ? "Check in first."
      : action === "COME_BACK" ? "You are not marked as out of the shop."
      : "That action is not available right now.";
    return refuse("NOT_ALLOWED", why);
  }

  // 2. Where is the phone?
  if (position.mocked) {
    return refuse("MOCK_LOCATION", "Your phone says its location is being faked. Turn off any mock-location or GPS spoofing app and try again.");
  }
  const verdict = geo.evaluateGeofence(
    { branch, lat: position.lat, lng: position.lng, accuracy: position.accuracy },
    { maxAccuracyMeters: config().maxAccuracyMeters }
  );
  const geoFields = { distanceMeters: verdict.distanceMeters, radiusMeters: verdict.radiusMeters };

  // Leaving is recorded wherever the person is (they are, after all, leaving); every other action needs them at the shop.
  const needsInside = action !== "GO_OUT";
  if (needsInside && !verdict.allowed) {
    return refuse(verdict.code, verdict.message, geoFields);
  }
  if (!needsInside && verdict.code === "BRANCH_NOT_CONFIGURED") {
    return refuse(verdict.code, verdict.message, geoFields);
  }

  // 3. Record it
  const location = {
    lat: position.lat,
    lng: position.lng,
    accuracyMeters: Number.isFinite(position.accuracy) ? Math.round(position.accuracy) : null,
    distanceMeters: verdict.distanceMeters,
    method,
    capturedAt: new Date(),
  };
  const source = method === "QR" ? "BRANCH_QR" : method === "APP" ? "MOBILE_APP" : "WHATSAPP_LINK";
  const common = { employeeId: idStr(employee._id), branchId: idStr(branch._id), attendanceDate, source };
  const auth = { isSuperAdmin: true, role: "SYSTEM" }; // identity and branch were verified above

  let attendance = null;
  let minutesAway = null;
  if (action === "CHECK_IN") {
    attendance = await dailyAttendanceService.recordCheckIn({ ...common, checkIn: time }, null, auth, { location });
  } else if (action === "CHECK_OUT") {
    attendance = await dailyAttendanceService.recordCheckOut({ ...common, checkOut: time }, null, auth, { location });
  } else if (action === "COME_BACK") {
    minutesAway = Math.max(0, minutesOf(time) - minutesOf(state.outSince));
  }

  const eventDoc = await AttendanceLocationEvent.create({
    ...base,
    ...geoFields,
    result: "ACCEPTED",
    code: needsInside ? "INSIDE" : verdict.code,
    message: needsInside ? verdict.message : verdict.allowed ? "Left the shop from inside the geofence." : verdict.message,
    minutesAway,
  });

  // 4. Tell the admin about leaving and returning (check-in/out are visible on the attendance page already)
  if (action === "GO_OUT" || action === "COME_BACK") {
    const detail =
      action === "GO_OUT"
        ? `${ACTION_LABEL.GO_OUT}${reason ? ` (${reason})` : ""}`
        : `${ACTION_LABEL.COME_BACK}${minutesAway !== null ? `, away ${minutesAway} min` : ""}`;
    await alertAdmins({ employee, branch, event: detail, time, eventDoc });
  }

  const nextState = await todayState(employee._id, attendanceDate);
  return {
    ok: true,
    action,
    time,
    message:
      action === "CHECK_IN" ? `Checked in at ${time}.`
      : action === "CHECK_OUT" ? `Checked out at ${time}.`
      : action === "GO_OUT" ? `Marked as out of the shop at ${time}. Your manager has been told.`
      : `Welcome back. You were away ${minutesAway} min.`,
    distanceMeters: verdict.distanceMeters,
    status: attendance ? attendance.status : undefined,
    state: nextState,
  };
}

const parsePosition = (body = {}) => ({
  lat: body.lat === undefined || body.lat === null || body.lat === "" ? undefined : Number(body.lat),
  lng: body.lng === undefined || body.lng === null || body.lng === "" ? undefined : Number(body.lng),
  accuracy: body.accuracy === undefined || body.accuracy === null || body.accuracy === "" ? undefined : Number(body.accuracy),
  // The Android app reports when the phone says its location comes from a "mock location" app (a GPS spoofer)
  mocked: body.mocked === true,
});

const ACTIONS = ["CHECK_IN", "CHECK_OUT", "GO_OUT", "COME_BACK"];
function parseAction(value) {
  const a = String(value || "").toUpperCase();
  if (!ACTIONS.includes(a)) throw ApiError.badRequest("Choose what you want to do: check in, check out, going out, or I'm back.");
  return a;
}
function cleanReason(value) {
  return String(value || "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 80);
}

// ── personal link flow ──────────────────────────────────────────────────────

async function loadLink(token) {
  const bad = () => ApiError.notFound("This check-in link is not valid. Ask your manager to send a new one.");
  if (!token || typeof token !== "string" || token.length < 20 || token.length > 200) throw bad();
  const link = await AttendanceCheckInLink.findOne({ tokenHash: sha256(token) });
  if (!link) throw bad();
  if (link.status !== "ACTIVE") throw ApiError.badRequest("This check-in link was replaced by a newer one. Use the latest link you received.");
  if (link.expiresAt.getTime() < Date.now()) throw ApiError.badRequest("This check-in link has expired. Ask your manager to send a new one.");
  if (link.attendanceDate !== attendanceDateUtils.getCurrentDateIST()) {
    throw ApiError.badRequest("This check-in link was for another day. Ask your manager to send today's link.");
  }
  return link;
}

async function getLinkContext(token) {
  const link = await loadLink(token);
  const employee = await Employee.findById(link.employeeId);
  await assertEmployeeCanPunch(employee);
  const branch = await resolveBranchForToday(employee, link.attendanceDate);
  return {
    employee: publicEmployee(employee),
    branch: { name: branch.name, configured: Boolean(geo.getBranchCenter(branch)), radiusMeters: geo.getBranchRadius(branch) },
    attendanceDate: link.attendanceDate,
    state: await todayState(employee._id, link.attendanceDate),
  };
}

async function submitByLink(token, body, meta) {
  const link = await loadLink(token);
  const employee = await Employee.findById(link.employeeId);
  await assertEmployeeCanPunch(employee);
  const branch = await resolveBranchForToday(employee, link.attendanceDate);
  const result = await _act({
    employee,
    branch,
    action: parseAction(body.action),
    method: "LINK",
    position: parsePosition(body),
    reason: cleanReason(body.reason),
    meta,
  });
  link.lastUsedAt = new Date();
  await link.save();
  return result;
}

/**
 * Creates (or replaces) today's link for each employee and sends it on WhatsApp.
 * Returns one row per employee, including the link itself, so a manager can copy it if sending is not set up.
 */
async function sendLinks({ branchId, employeeIds, createdBy }) {
  if (!mongoose.Types.ObjectId.isValid(branchId)) throw ApiError.badRequest("Choose a branch.");
  const attendanceDate = attendanceDateUtils.getCurrentDateIST();
  const branch = await Branch.findById(branchId);
  if (!branch) throw ApiError.notFound("Branch not found.");

  const filter = {
    isActive: { $ne: false },
    employmentStatus: { $nin: ["INACTIVE", "LEFT"] },
    branchId: { $in: [String(branchId), new mongoose.Types.ObjectId(branchId)] },
  };
  if (Array.isArray(employeeIds) && employeeIds.length) {
    const valid = employeeIds.filter((id) => mongoose.Types.ObjectId.isValid(id));
    filter._id = { $in: valid };
  }
  const employees = await Employee.find(filter).sort({ name: 1 });
  const cfg = config();

  const rows = [];
  for (const employee of employees) {
    const token = newLinkToken();
    await AttendanceCheckInLink.updateMany(
      { employeeId: employee._id, attendanceDate, status: "ACTIVE" },
      { $set: { status: "REVOKED" } }
    );
    const link = await AttendanceCheckInLink.create({
      tokenHash: sha256(token),
      employeeId: employee._id,
      branchId: branch._id,
      attendanceDate,
      expiresAt: endOfDayLinkExpiry(attendanceDate),
      createdBy: createdBy || null,
      mobile: employee.mobile,
    });
    const url = `${cfg.publicBaseUrl}/checkin/${token}`;
    const sent = await messenger.sendCheckInLink({ to: employee.mobile, employeeName: employee.name, branchName: branch.name, link: url });
    link.whatsappStatus = sent.status;
    link.whatsappProvider = sent.provider || "";
    link.whatsappMessageId = sent.messageId || null;
    link.whatsappError = sent.error || null;
    link.sentAt = sent.status === "SENT" ? new Date() : null;
    await link.save();
    rows.push({
      employeeId: idStr(employee._id),
      name: employee.name,
      employeeCode: employee.employeeCode,
      mobile: employee.mobile,
      status: sent.status,
      error: sent.error || null,
      url,
    });
  }
  return { attendanceDate, branch: { _id: idStr(branch._id), name: branch.name }, total: rows.length, sent: rows.filter((r) => r.status === "SENT").length, rows };
}

// ── branch QR flow ──────────────────────────────────────────────────────────

async function getQrContext(qrToken) {
  const branch = await verifyQrToken(qrToken);
  return {
    branch: { name: branch.name, configured: Boolean(geo.getBranchCenter(branch)), radiusMeters: geo.getBranchRadius(branch) },
  };
}

/** After this many wrong employee code / mobile pairs for one branch in 10 minutes, the QR flow pauses. */
const QR_FAIL_WINDOW_MS = 10 * 60 * 1000;
const QR_FAIL_LIMIT = 20;

async function identifyByCodeAndMobile(branch, employeeCode, mobile) {
  const code = String(employeeCode || "").trim();
  const digits = String(mobile || "").replace(/\D/g, "").slice(-10);
  const since = new Date(Date.now() - QR_FAIL_WINDOW_MS);
  const recentFails = await AttendanceLocationEvent.countDocuments({
    branchId: branch._id,
    method: "QR",
    code: "UNKNOWN_EMPLOYEE",
    createdAt: { $gte: since },
  });
  if (recentFails >= QR_FAIL_LIMIT) {
    throw ApiError.badRequest("Too many wrong employee code / mobile attempts. Wait a few minutes and try again.");
  }
  const notFound = ApiError.badRequest("Employee code and mobile number do not match any employee of this branch.", { code: "UNKNOWN_EMPLOYEE" });
  if (!code || digits.length !== 10) throw notFound;

  const employee = await Employee.findOne({ employeeCode: new RegExp(`^${code.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i"), mobile: digits });
  if (!employee) {
    await AttendanceLocationEvent.create({
      employeeId: new mongoose.Types.ObjectId(),
      branchId: branch._id,
      attendanceDate: attendanceDateUtils.getCurrentDateIST(),
      action: "CHECK_IN",
      method: "QR",
      result: "REJECTED",
      code: "UNKNOWN_EMPLOYEE",
      message: "Unknown employee code or mobile",
    });
    throw notFound;
  }
  return employee;
}

async function qrLookup(qrToken, body) {
  const branch = await verifyQrToken(qrToken);
  const employee = await identifyByCodeAndMobile(branch, body.employeeCode, body.mobile);
  await assertEmployeeCanPunch(employee);
  const attendanceDate = attendanceDateUtils.getCurrentDateIST();
  const todayBranch = await resolveBranchForToday(employee, attendanceDate);
  if (idStr(todayBranch._id) !== idStr(branch._id)) {
    throw ApiError.badRequest(`You are assigned to ${todayBranch.name} today. Use the QR code at that branch.`, { code: "OTHER_BRANCH" });
  }
  return { employee: publicEmployee(employee), state: await todayState(employee._id, attendanceDate) };
}

async function submitByQr(qrToken, body, meta) {
  const branch = await verifyQrToken(qrToken);
  const employee = await identifyByCodeAndMobile(branch, body.employeeCode, body.mobile);
  await assertEmployeeCanPunch(employee);
  const todayBranch = await resolveBranchForToday(employee, attendanceDateUtils.getCurrentDateIST());
  if (idStr(todayBranch._id) !== idStr(branch._id)) {
    throw ApiError.badRequest(`You are assigned to ${todayBranch.name} today. Use the QR code at that branch.`, { code: "OTHER_BRANCH" });
  }
  return _act({
    employee,
    branch,
    action: parseAction(body.action),
    method: "QR",
    position: parsePosition(body),
    reason: cleanReason(body.reason),
    meta,
  });
}

// ── signed-in employee flow (the mobile app) ────────────────────────────────

/** The employee behind a signed-in account. Accounts without an employee (standalone admins) cannot punch. */
async function employeeOfUser(user) {
  const id = user && user.employeeId ? idStr(user.employeeId) : "";
  if (!id || !mongoose.Types.ObjectId.isValid(id)) {
    throw ApiError.forbidden("This account is not linked to an employee, so it cannot mark attendance.");
  }
  const employee = await Employee.findById(id);
  await assertEmployeeCanPunch(employee);
  return employee;
}

async function getMyContext(user) {
  const employee = await employeeOfUser(user);
  const attendanceDate = attendanceDateUtils.getCurrentDateIST();
  const branch = await resolveBranchForToday(employee, attendanceDate);
  return {
    employee: publicEmployee(employee),
    branch: { name: branch.name, configured: Boolean(geo.getBranchCenter(branch)), radiusMeters: geo.getBranchRadius(branch) },
    attendanceDate,
    state: await todayState(employee._id, attendanceDate),
  };
}

async function submitMine(user, body, meta) {
  const employee = await employeeOfUser(user);
  const branch = await resolveBranchForToday(employee, attendanceDateUtils.getCurrentDateIST());
  return _act({
    employee,
    branch,
    action: parseAction(body.action),
    method: "APP",
    position: parsePosition(body),
    reason: cleanReason(body.reason),
    meta,
  });
}

// ── for the manager's screen ────────────────────────────────────────────────

async function getBranchQr(branchId) {
  const branch = await Branch.findById(branchId);
  if (!branch) throw ApiError.notFound("Branch not found.");
  const cfg = config();
  const token = makeQrToken(branch);
  return {
    branch: { _id: idStr(branch._id), name: branch.name, code: branch.code, configured: Boolean(geo.getBranchCenter(branch)), radiusMeters: geo.getBranchRadius(branch) },
    url: `${cfg.publicBaseUrl}/checkin/qr/${token}`,
    rotates: cfg.qrRotateMinutes > 0,
    rotateMinutes: cfg.qrRotateMinutes,
  };
}

async function resetBranchQr(branchId) {
  const branch = await Branch.findByIdAndUpdate(branchId, { $inc: { attendanceQrVersion: 1 } }, { new: true });
  if (!branch) throw ApiError.notFound("Branch not found.");
  return getBranchQr(branchId);
}

/** Today's (or another day's) log for a branch: who punched, who was turned away and why, who left and came back. */
async function listEvents({ branchId, date, result, limit = 200 }) {
  const filter = { branchId: new mongoose.Types.ObjectId(branchId), attendanceDate: date || attendanceDateUtils.getCurrentDateIST() };
  if (result) filter.result = result;
  const rows = await AttendanceLocationEvent.find(filter)
    .sort({ createdAt: -1 })
    .limit(Math.min(500, Math.max(1, Number(limit) || 200)))
    .populate({ path: "employeeId", select: "name employeeCode" })
    .lean();
  return rows.map((r) => ({
    _id: idStr(r._id),
    employee: r.employeeId && r.employeeId.name ? { name: r.employeeId.name, employeeCode: r.employeeId.employeeCode } : { name: "Unknown", employeeCode: "" },
    action: r.action,
    method: r.method,
    result: r.result,
    code: r.code,
    message: r.message,
    time: r.time,
    distanceMeters: r.distanceMeters,
    accuracyMeters: r.accuracyMeters,
    outReason: r.outReason,
    minutesAway: r.minutesAway,
    adminNotified: r.adminNotified,
    createdAt: r.createdAt,
  }));
}

module.exports = {
  // exported for the routes
  getLinkContext,
  submitByLink,
  sendLinks,
  getQrContext,
  qrLookup,
  submitByQr,
  getMyContext,
  submitMine,
  getBranchQr,
  resetBranchQr,
  listEvents,
  // exported for tests
  makeQrToken,
  verifyQrToken,
  _act,
  config,
};
