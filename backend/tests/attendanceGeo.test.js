/**
 * Geofenced attendance: distance rules, WhatsApp link, branch QR, and the signed-in app flow.
 *
 *   npm run test:attendance-geo
 *
 * The geo-rule tests need nothing. The rest need a local MongoDB (default mongodb://127.0.0.1:27017) and use a scratch
 * database that is DROPPED at the end. Set TEST_MONGODB_URI to use another server; its database name must contain "test"
 * so this can never wipe a real database. If MongoDB is not reachable those tests are skipped.
 */
process.env.NODE_ENV = "test";
process.env.ATTENDANCE_PUBLIC_URL = "https://printz.example.com";
process.env.ATTENDANCE_ADMIN_ALERT_NUMBERS = "9000000001";
process.env.ATTENDANCE_WHATSAPP_PROVIDER = "log";

const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const geo = require("../src/utils/helpers/geo.util");

const TEST_URI = process.env.TEST_MONGODB_URI || "mongodb://127.0.0.1:27017/printz_attendance_geo_test";
const dbName = TEST_URI.split("?")[0].split("/").pop();

// The branch centre, and a helper for "a phone this many metres north of it"
const C = { lat: 12.9716, lng: 77.5946 };
const at = (metresNorth, accuracy = 15) => ({ lat: C.lat + metresNorth / 111320, lng: C.lng, accuracy });

const rejects = async (fn, code) => {
  let error;
  try {
    await fn();
  } catch (e) {
    error = e;
  }
  assert.ok(error, "expected the request to be refused, but it was accepted");
  if (code) assert.equal(error.details && error.details.code, code, error.message);
  return error;
};

describe("geofence rules (no database)", () => {
  const branch = { geo: { lat: C.lat, lng: C.lng }, geofenceRadiusMeters: 100 };
  const verdict = (p) => geo.evaluateGeofence({ branch, ...p });

  it("measures distance", () => {
    const d = geo.distanceMeters(C.lat, C.lng, C.lat + 100 / 111320, C.lng);
    assert.ok(Math.abs(d - 100) < 1);
  });
  it("accepts inside and refuses outside the radius", () => {
    assert.equal(verdict(at(30)).code, "INSIDE");
    assert.equal(verdict(at(99)).code, "INSIDE");
    assert.equal(verdict(at(150)).code, "OUTSIDE");
  });
  it("refuses missing, impossible and vague readings", () => {
    assert.equal(verdict({ lat: undefined, lng: undefined, accuracy: 10 }).code, "NO_LOCATION");
    assert.equal(verdict({ lat: 0, lng: 0, accuracy: 10 }).code, "BAD_LOCATION");
    assert.equal(verdict({ lat: 95, lng: 10, accuracy: 10 }).code, "BAD_LOCATION");
    assert.equal(verdict({ lat: C.lat, lng: C.lng, accuracy: undefined }).code, "BAD_LOCATION");
    assert.equal(verdict({ lat: C.lat, lng: C.lng, accuracy: 500 }).code, "LOW_ACCURACY");
  });
  it("never lets anyone in when the branch has no location", () => {
    const none = geo.evaluateGeofence({ branch: { geo: { lat: null, lng: null } }, lat: C.lat, lng: C.lng, accuracy: 5 });
    assert.equal(none.code, "BRANCH_NOT_CONFIGURED");
    assert.equal(none.allowed, false);
  });
});

describe("geofenced attendance (needs MongoDB)", () => {
  let skip = null;
  let M; // models and services, loaded after the connection
  let branch, noGeoBranch, asha, ravi, meera, ashaToken;

  before(async () => {
    if (!/test/i.test(dbName)) {
      skip = `refusing to run: the test database name "${dbName}" must contain "test".`;
      return;
    }
    try {
      await mongoose.connect(TEST_URI, { serverSelectionTimeoutMS: 3000 });
    } catch (e) {
      skip = `MongoDB is not reachable at ${TEST_URI} (${e.message.split("\n")[0]})`;
      return;
    }
    await mongoose.connection.dropDatabase();
    skip = null;
    M = {
      Employee: require("../src/modules/employees/models/Employee"),
      Policy: require("../src/modules/attendance/models/AttendancePolicy"),
      Daily: require("../src/modules/attendance/models/DailyAttendance"),
      Event: require("../src/modules/attendance/models/AttendanceLocationEvent"),
      Link: require("../src/modules/attendance/models/AttendanceCheckInLink"),
      svc: require("../src/modules/attendance/services/attendanceGeoCheckin.service"),
      branches: require("../src/modules/branches/services/branch.service"),
    };

    branch = await M.branches.createBranch({ name: "Test Branch", code: "TB1", address: "x", geo: { lat: C.lat, lng: C.lng }, geofenceRadiusMeters: 100 });
    noGeoBranch = await M.branches.createBranch({ name: "No Geo Branch", code: "NG1", address: "x" });
    for (const b of [branch, noGeoBranch]) {
      // Open all day, no weekly off: the tests must pass whatever day and time they run
      await M.Policy.create({ name: `P ${b.code}`, code: `P-${b.code}`, branchId: b._id, workingHoursPerDay: 8, shiftStartTime: "00:00", shiftEndTime: "23:59", halfDayHours: 4, fullDayHours: 8, weeklyOffDays: [], isActive: true });
    }
    const mk = (name, code, mobile, b) => M.Employee.create({ employeeCode: code, name, mobile, branchId: b._id, joiningDate: new Date("2026-01-01") });
    asha = await mk("Asha", "EMP001", "9845000001", branch);
    ravi = await mk("Ravi", "EMP002", "9845000002", branch);
    meera = await mk("Meera", "EMP004", "9845000004", branch);
  });

  after(async () => {
    // A test that is skipped for lack of MongoDB passes silently, so say so out loud
    if (skip) console.warn(`\n*** DATABASE TESTS SKIPPED: ${skip}\n`);
    if (!skip) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  const idIn = (e) => ({ $in: [String(e._id), e._id] }); // DailyAttendance.employeeId is stored as a string

  it("branch location and radius are validated and saved", async () => {
    if (skip) return;
    assert.equal(branch.geo.lat, C.lat);
    await assert.rejects(() => M.branches.createBranch({ name: "Bad", code: "BAD", geo: { lat: 200, lng: 5 } }), /valid latitude/);
    await assert.rejects(() => M.branches.createBranch({ name: "Bad2", code: "BAD2", geofenceRadiusMeters: 5 }), /between 20 and 2000/);
    // A legacy text "location" (the old branch form sends the address under that name) must not touch the coordinates
    const updated = await M.branches.updateBranch(branch._id, { location: "12 Main Road", geofenceRadiusMeters: 100 });
    assert.equal(updated.geo.lat, C.lat);
  });

  describe("personal WhatsApp link", () => {
    const punch = (action, pos, extra = {}) => M.svc.submitByLink(ashaToken, { action, ...pos, ...extra }, { ip: "1.2.3.4", userAgent: "test" });

    it("creates links, stores only a hash, and does not expose the token", async () => {
      if (skip) return;
      const sent = await M.svc.sendLinks({ branchId: String(branch._id) });
      assert.equal(sent.total, 3);
      const row = sent.rows.find((r) => r.name === "Asha");
      assert.equal(row.status, "MOCK");
      assert.ok(row.url.startsWith("https://printz.example.com/checkin/"));
      ashaToken = row.url.split("/checkin/")[1];
      const docs = await M.Link.find({}).lean();
      assert.ok(docs.every((d) => !JSON.stringify(d).includes(ashaToken)));
      await assert.rejects(() => M.svc.getLinkContext("x".repeat(43)), /not valid/);
    });

    it("refuses an outside, vague or location-less check-in and records nothing", async () => {
      if (skip) return;
      const e = await rejects(() => punch("CHECK_IN", at(400)), "OUTSIDE");
      assert.match(e.message, /m from the branch/);
      await rejects(() => punch("CHECK_IN", at(5, 400)), "LOW_ACCURACY");
      await rejects(() => punch("CHECK_IN", {}), "NO_LOCATION");
      await rejects(() => punch("CHECK_OUT", at(5)), "NOT_ALLOWED");
      assert.equal(await M.Daily.countDocuments({ employeeId: idIn(asha) }), 0);
      assert.ok(await M.Event.findOne({ employeeId: asha._id, code: "OUTSIDE", result: "REJECTED" }));
    });

    it("accepts a check-in inside the shop, stores the location, and blocks a second check-in", async () => {
      if (skip) return;
      const r = await punch("CHECK_IN", at(20));
      assert.ok(r.ok);
      const rec = await M.Daily.findOne({ employeeId: idIn(asha) }).lean();
      assert.equal(rec.source, "WHATSAPP_LINK");
      assert.equal(rec.checkInLocation.method, "LINK");
      assert.ok(rec.checkInLocation.distanceMeters <= 25);
      await rejects(() => punch("CHECK_IN", at(20)), "NOT_ALLOWED");
    });

    it("going out alerts the admin; coming back needs the shop; check-out needs the shop", async () => {
      if (skip) return;
      await punch("GO_OUT", at(10), { reason: "Bank <b>work</b>" });
      const out = await M.Event.findOne({ employeeId: asha._id, action: "GO_OUT", result: "ACCEPTED" }).lean();
      assert.equal(out.outReason, "Bank bwork/b"); // angle brackets are stripped
      assert.equal(out.adminNotified, true);
      await rejects(() => punch("CHECK_OUT", at(10)), "NOT_ALLOWED"); // still out
      await rejects(() => punch("COME_BACK", at(600)), "OUTSIDE");
      assert.equal((await M.svc.getLinkContext(ashaToken)).state.isOut, true);
      await punch("COME_BACK", at(15));
      const back = await M.Event.findOne({ employeeId: asha._id, action: "COME_BACK", result: "ACCEPTED" }).lean();
      assert.equal(typeof back.minutesAway, "number");
      await rejects(() => punch("CHECK_OUT", at(900)), "OUTSIDE");
      // check-in and check-out in the same minute is an existing rule, so move the check-in earlier
      await M.Daily.updateOne({ employeeId: idIn(asha) }, { $set: { checkIn: "00:01" } });
      const done = await punch("CHECK_OUT", at(10));
      assert.deepEqual(done.state.allowedActions, []);
      assert.ok((await M.Daily.findOne({ employeeId: idIn(asha) }).lean()).checkOutLocation.lat);
    });

    it("a newer link replaces the older one", async () => {
      if (skip) return;
      await M.svc.sendLinks({ branchId: String(branch._id), employeeIds: [String(asha._id)] });
      await assert.rejects(() => M.svc.getLinkContext(ashaToken), /replaced by a newer one/);
    });
  });

  describe("branch QR", () => {
    let qrToken;
    const qpunch = (action, pos, who = { employeeCode: "EMP002", mobile: "9845000002" }) => M.svc.submitByQr(qrToken, { action, ...pos, ...who }, {});

    it("verifies the QR and refuses tampered or malformed ones", async () => {
      if (skip) return;
      const qr = await M.svc.getBranchQr(String(branch._id));
      qrToken = qr.url.split("/checkin/qr/")[1];
      assert.equal((await M.svc.verifyQrToken(qrToken)).name, "Test Branch");
      await assert.rejects(() => M.svc.verifyQrToken(qrToken.slice(0, -2) + "xx"), /not valid/);
      await assert.rejects(() => M.svc.verifyQrToken("abc"), /not valid/);
    });

    it("identifies the employee by code and mobile, then applies the geofence", async () => {
      if (skip) return;
      await rejects(() => qpunch("CHECK_IN", at(5), { employeeCode: "EMP002", mobile: "9999999999" }), "UNKNOWN_EMPLOYEE");
      await rejects(() => qpunch("CHECK_IN", at(700)), "OUTSIDE");
      assert.ok((await qpunch("CHECK_IN", at(12))).ok);
      const rec = await M.Daily.findOne({ employeeId: idIn(ravi) }).lean();
      assert.equal(rec.source, "BRANCH_QR");
      const found = await M.svc.qrLookup(qrToken, { employeeCode: "emp002", mobile: "98450 00002" });
      assert.deepEqual(found.state.allowedActions, ["GO_OUT", "CHECK_OUT"]);
    });

    it("replacing the QR kills the old code", async () => {
      if (skip) return;
      const fresh = await M.svc.resetBranchQr(String(branch._id));
      await assert.rejects(() => M.svc.verifyQrToken(qrToken), /replaced/);
      assert.ok((await M.svc.verifyQrToken(fresh.url.split("/checkin/qr/")[1])).name);
    });

    it("a rotating QR expires after a couple of time slots", async () => {
      if (skip) return;
      process.env.ATTENDANCE_QR_ROTATE_MINUTES = "5";
      try {
        const now = Date.now();
        const b = await mongoose.model("Branch").findById(branch._id);
        await assert.rejects(() => M.svc.verifyQrToken(M.svc.makeQrToken(b, now - 16 * 60 * 1000), now), /expired/);
        assert.ok((await M.svc.verifyQrToken(M.svc.makeQrToken(b, now), now)).name);
      } finally {
        delete process.env.ATTENDANCE_QR_ROTATE_MINUTES;
      }
    });
  });

  describe("branch without a location", () => {
    it("refuses every punch", async () => {
      if (skip) return;
      const sent = await M.svc.sendLinks({ branchId: String(noGeoBranch._id) });
      await M.Employee.create({ employeeCode: "EMP003", name: "Nora", mobile: "9845000003", branchId: noGeoBranch._id, joiningDate: new Date("2026-01-01") });
      const sent2 = await M.svc.sendLinks({ branchId: String(noGeoBranch._id) });
      const tk = sent2.rows[0].url.split("/checkin/")[1];
      const e = await rejects(() => M.svc.submitByLink(tk, { action: "CHECK_IN", ...at(0) }, {}), "BRANCH_NOT_CONFIGURED");
      assert.match(e.message, /not been set up/);
      assert.equal(sent.total, 0);
    });
  });

  describe("signed-in mobile app", () => {
    it("works only for an account linked to an active employee", async () => {
      if (skip) return;
      await assert.rejects(() => M.svc.getMyContext({ employeeId: null }), /not linked to an employee/);
      await assert.rejects(() => M.svc.submitMine({}, { action: "CHECK_IN", ...at(0) }, {}), /not linked to an employee/);
      const me = { employeeId: meera._id };
      assert.deepEqual((await M.svc.getMyContext(me)).state.allowedActions, ["CHECK_IN"]);
      await rejects(() => M.svc.submitMine(me, { action: "CHECK_IN", ...at(800) }, {}), "OUTSIDE");
      assert.ok((await M.svc.submitMine(me, { action: "CHECK_IN", ...at(10) }, {})).ok);
      const rec = await M.Daily.findOne({ employeeId: idIn(meera) }).lean();
      assert.equal(rec.source, "MOBILE_APP");
      assert.equal(rec.checkInLocation.method, "APP");
    });

    it("refuses a phone that reports a mock location, even when the position is inside", async () => {
      if (skip) return;
      await rejects(() => M.svc.submitMine({ employeeId: meera._id }, { action: "GO_OUT", mocked: true, ...at(5) }, {}), "MOCK_LOCATION");
    });

    it("refuses a deactivated employee", async () => {
      if (skip) return;
      await M.Employee.updateOne({ _id: meera._id }, { $set: { isActive: false } });
      await assert.rejects(() => M.svc.getMyContext({ employeeId: meera._id }), /not active/);
    });
  });

  it("the manager's log lists accepted and refused attempts", async () => {
    if (skip) return;
    const all = await M.svc.listEvents({ branchId: String(branch._id) });
    assert.ok(all.some((x) => x.result === "REJECTED") && all.some((x) => x.action === "GO_OUT"));
    const refused = await M.svc.listEvents({ branchId: String(branch._id), result: "REJECTED" });
    assert.ok(refused.every((x) => x.result === "REJECTED"));
  });
});
