const mongoose = require("mongoose");
const ApiError = require("../../../utils/errors/ApiError");

/**
 * Employee birthdays and job anniversaries for the Admin dashboard.
 *
 * Only the day and month of a birth date are used, and no age is returned. The date of an item is its next
 * occurrence (so a birthday on 5 Jan seen on 28 Nov is dated 5 Jan next year).
 * Days are counted in Indian time, like the rest of the dashboard.
 */

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DEFAULT_DAYS = 30;
const MAX_DAYS = 90;
const DEFAULT_UPCOMING_LIMIT = 20;
// A photo kept inside the user record as a data URL is sent with the list only when it is small
const MAX_INLINE_PHOTO_CHARS = 150000;

const istParts = (value) => {
  const t = new Date(new Date(value).getTime() + IST_OFFSET_MS);
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
};
const dayNumber = ({ y, m, d }) => Math.floor(Date.UTC(y, m - 1, d) / 86400000);
const isLeapYear = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
const pad = (n) => String(n).padStart(2, "0");
const isoOf = ({ y, m, d }) => `${y}-${pad(m)}-${pad(d)}`;
const validDate = (v) => v && !Number.isNaN(new Date(v).getTime());

// 29 Feb is celebrated on 28 Feb in years that have no 29 Feb
const occurrenceIn = (m, d, year) => (m === 2 && d === 29 && !isLeapYear(year) ? { y: year, m: 2, d: 28 } : { y: year, m, d });

/** The next time (today included) a yearly event on month m, day d happens. */
function nextOccurrence(m, d, today) {
  const thisYear = occurrenceIn(m, d, today.y);
  return dayNumber(thisYear) >= dayNumber(today) ? thisYear : occurrenceIn(m, d, today.y + 1);
}

const byDateThenName = (a, b) => a.daysUntil - b.daysUntil || String(a.name).localeCompare(String(b.name));

/**
 * Pure part: from employee rows to { today, windowDays, birthdays, anniversaries }.
 * `employees` need { _id, name, employeeCode, dateOfBirth, joiningDate, leavingDate, branchId, roleId }.
 */
function computeCelebrations({ employees, branchNames, roleNames, now = new Date(), days = DEFAULT_DAYS, upcomingLimit = DEFAULT_UPCOMING_LIMIT }) {
  const today = istParts(now);
  const birthdays = [];
  const anniversaries = [];

  for (const e of employees) {
    // Someone who has already left is not celebrated
    if (validDate(e.leavingDate) && new Date(e.leavingDate) < now) continue;

    const base = {
      id: String(e._id),
      employeeCode: e.employeeCode || "",
      name: e.name || "-",
      branch: branchNames.get(String(e.branchId)) || "",
      role: roleNames.get(String(e.roleId)) || "",
      photoUrl: null,
    };

    if (validDate(e.dateOfBirth)) {
      const p = istParts(e.dateOfBirth);
      const next = nextOccurrence(p.m, p.d, today);
      const daysUntil = dayNumber(next) - dayNumber(today);
      if (daysUntil <= days) birthdays.push({ ...base, date: isoOf(next), daysUntil });
    }

    if (validDate(e.joiningDate)) {
      const p = istParts(e.joiningDate);
      const next = nextOccurrence(p.m, p.d, today);
      const daysUntil = dayNumber(next) - dayNumber(today);
      const years = next.y - p.y;
      // Someone who joined this year (or is yet to join) has no anniversary to show
      if (years >= 1 && daysUntil <= days) anniversaries.push({ ...base, date: isoOf(next), daysUntil, years });
    }
  }

  const split = (list) => {
    const sorted = [...list].sort(byDateThenName);
    const upcoming = sorted.filter((i) => i.daysUntil > 0);
    return {
      today: sorted.filter((i) => i.daysUntil === 0),
      upcoming: upcoming.slice(0, upcomingLimit),
      upcomingTotal: upcoming.length,
    };
  };

  return { today: isoOf(today), windowDays: days, birthdays: split(birthdays), anniversaries: split(anniversaries) };
}

/** A photo that can be sent with the list, or null (the screen then shows the person's initials). */
function usablePhoto(url) {
  if (typeof url !== "string" || !url) return null;
  if (url.startsWith("data:image/")) return url.length <= MAX_INLINE_PHOTO_CHARS ? url : null;
  if (url.startsWith("/uploads/") || /^https?:\/\//i.test(url)) return url;
  return null;
}

/**
 * GET part: reads the employees (all branches, or one) and adds branch and role names and profile photos.
 * `db` is the Mongo database handle (the one in use unless a test passes its own).
 */
async function getCelebrations({ branchId, days } = {}, { db = mongoose.connection.db, now = new Date() } = {}) {
  const windowDays = days === undefined || days === null || days === "" ? DEFAULT_DAYS : Number(days);
  if (!Number.isInteger(windowDays) || windowDays < 1 || windowDays > MAX_DAYS) {
    throw ApiError.badRequest(`Invalid 'days'. Must be a whole number between 1 and ${MAX_DAYS}.`);
  }

  let branchMatch = {};
  if (branchId && String(branchId).toUpperCase() !== "ALL") {
    if (!mongoose.Types.ObjectId.isValid(branchId)) throw ApiError.badRequest("Invalid 'branchId'.");
    branchMatch = { branchId: { $in: [new mongoose.Types.ObjectId(branchId), String(branchId)] } };
  }

  const [employees, branches, roles] = await Promise.all([
    db
      .collection("employees")
      .find({ ...branchMatch, isActive: { $ne: false }, employmentStatus: { $nin: ["INACTIVE", "LEFT"] } })
      .project({ name: 1, employeeCode: 1, dateOfBirth: 1, joiningDate: 1, leavingDate: 1, branchId: 1, roleId: 1 })
      .toArray(),
    db.collection("branches").find({}).project({ name: 1 }).toArray(),
    db.collection("roles").find({}).project({ name: 1 }).toArray(),
  ]);

  const result = computeCelebrations({
    employees,
    branchNames: new Map(branches.map((b) => [String(b._id), b.name])),
    roleNames: new Map(roles.map((r) => [String(r._id), r.name])),
    now,
    days: windowDays,
  });

  // Photos live on the login account linked to the employee; only the people being shown are looked up
  const shown = [...result.birthdays.today, ...result.birthdays.upcoming, ...result.anniversaries.today, ...result.anniversaries.upcoming];
  const ids = [...new Set(shown.map((i) => i.id))];
  if (ids.length) {
    const wanted = ids.flatMap((id) => (mongoose.Types.ObjectId.isValid(id) ? [id, new mongoose.Types.ObjectId(id)] : [id]));
    const users = await db.collection("users").find({ employeeId: { $in: wanted } }).project({ employeeId: 1, profilePicUrl: 1 }).toArray();
    const photoByEmployee = new Map(users.map((u) => [String(u.employeeId), usablePhoto(u.profilePicUrl)]));
    for (const item of shown) item.photoUrl = photoByEmployee.get(item.id) || null;
  }

  return result;
}

module.exports = { getCelebrations, computeCelebrations, nextOccurrence, DEFAULT_DAYS, MAX_DAYS };
