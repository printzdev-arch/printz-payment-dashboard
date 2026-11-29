const mongoose = require("mongoose");
const Employee = require("../models/Employee");
const Branch = require("../../branches/models/Branch");
const employeeService = require("./employee.service");
const ApiError = require("../../../utils/errors/ApiError");
const rules = require("../../../utils/validation/fieldRules");
const { GOV_ID_TYPES, normalizeIdNumber } = require("../constants/govId");

/**
 * Bulk import of employees from CSV rows (the browser reads the file and sends the rows).
 *
 * Every row goes through the same rules as the Add employee form. With dryRun nothing is saved: each row is only
 * reported as valid or with what is wrong. Without it, every valid row is created through
 * employeeService.createEmployee (so the employee code, branch assignment and operator sync work exactly as when
 * one employee is added) and each row gets its own result. A bad row never stops the others.
 *
 * Not part of the CSV: the ID proof file and a login. Both can be added afterwards from the Employees screen.
 */

const MAX_ROWS_VALIDATE = 500;
const MAX_ROWS_IMPORT = 100;
const MAX_CELL = 500;

const IFSC_RE = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const ACCOUNT_RE = /^\d{9,18}$/;
const BANK_NAME_RE = /^[A-Za-z][A-Za-z .&'()-]{1,59}$/;

// The example row in the downloadable template. It is refused so it cannot be imported by mistake.
const SAMPLE_ROW = { name: "sample employee", mobile: "9000000000" };

const ID_TYPE_ALIASES = {
  AADHAAR: "AADHAAR",
  AADHAR: "AADHAAR",
  AADHAAR_CARD: "AADHAAR",
  PAN: "PAN",
  PAN_CARD: "PAN",
  VOTER_ID: "VOTER_ID",
  VOTER: "VOTER_ID",
  DRIVING_LICENCE: "DRIVING_LICENCE",
  DRIVING_LICENSE: "DRIVING_LICENCE",
  DL: "DRIVING_LICENCE",
  PASSPORT: "PASSPORT",
};

const cell = (v) => (v === undefined || v === null ? "" : String(v).replace(/^﻿/, "").trim().slice(0, MAX_CELL));
const collapse = (s) => s.replace(/\s+/g, " ");
const lower = (s) => collapse(s).toLowerCase();
const todayIso = () => new Date().toISOString().slice(0, 10);
const looksLikeScientific = (s) => /^\d+(\.\d+)?e\+?\d+$/i.test(s);
const EXCEL_HINT = " Excel may have turned the number into scientific notation (1.23E+11); format the column as Text and enter it again.";

/** "2026-04-01", "01/04/2026", "1-4-2026" or "01.04.2026" (day first) -> "2026-04-01". null when it is not a real date. */
function parseDate(value) {
  const s = cell(value);
  let y;
  let m;
  let d;
  let match = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (match) [, y, m, d] = match;
  else if ((match = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/))) [, d, m, y] = match;
  else return null;
  const iso = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  return rules.isDateOnly(iso) ? iso : null;
}

/** Digits of a mobile number: spaces, dashes and a +91 / 91 / 0 prefix are accepted. */
function normalizeMobile(value) {
  let digits = cell(value).replace(/[\s()-]/g, "").replace(/^\+/, "");
  if (/^\d+$/.test(digits)) {
    if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
    else if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  }
  return digits;
}

function findBranch(value, branches) {
  const s = cell(value);
  if (!s) return null;
  if (rules.isObjectId(s)) return branches.find((b) => String(b._id) === s) || null;
  const key = lower(s);
  return branches.find((b) => String(b.code || "").toLowerCase() === key) || branches.find((b) => lower(b.name || "") === key) || null;
}

/**
 * One row: returns { errors: [{ field, message }], dto, label }.
 * `ctx` has the branches and the authContext; duplicates are checked by the caller (they need the other rows).
 */
function validateRow(raw, { branches, authContext }) {
  const errors = [];
  const fail = (field, message) => errors.push({ field, message });
  const row = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};

  const name = collapse(cell(row.name));
  const mobile = normalizeMobile(row.mobile);
  const email = cell(row.email).toLowerCase();
  const address = cell(row.address);

  if (name.toLowerCase() === SAMPLE_ROW.name && mobile === SAMPLE_ROW.mobile) {
    fail("name", "This is the example row from the template. Delete it, or replace it with a real employee.");
  }

  if (!name) fail("name", "Name is required.");
  else if (!rules.isPersonName(name)) fail("name", "Name may contain only letters, spaces, apostrophes, hyphens and dots (2-100 characters).");

  if (!mobile) fail("mobile", "Mobile number is required.");
  else if (!rules.isMobile(mobile)) fail("mobile", "Mobile number must be exactly 10 digits." + (looksLikeScientific(cell(row.mobile)) ? EXCEL_HINT : ""));

  if (email && !rules.isEmail(email)) fail("email", "Email is not a valid email address.");

  // Branch
  let branch = null;
  if (!cell(row.branch)) fail("branch", "Branch is required (branch name or code).");
  else {
    branch = findBranch(row.branch, branches);
    if (!branch) fail("branch", `Branch "${cell(row.branch)}" was not found. Use a branch name or code exactly as in the Branches list.`);
    else {
      try {
        employeeService._assertBranchAuthorized(branch._id, authContext);
      } catch (err) {
        fail("branch", err.message || "You are not allowed to add employees to this branch.");
        branch = null;
      }
    }
  }

  // Dates
  const joiningRaw = cell(row.joiningDate);
  const leavingRaw = cell(row.leavingDate);
  const dobRaw = cell(row.dateOfBirth);
  const joiningDate = joiningRaw ? parseDate(joiningRaw) : null;
  const leavingDate = leavingRaw ? parseDate(leavingRaw) : null;
  const dateOfBirth = dobRaw ? parseDate(dobRaw) : null;
  if (joiningRaw && !joiningDate) fail("joiningDate", "Joining date must be a real date, for example 2026-04-01 or 01/04/2026.");
  if (leavingRaw && !leavingDate) fail("leavingDate", "Leaving date must be a real date, for example 2026-04-01 or 01/04/2026.");
  if (dobRaw && !dateOfBirth) fail("dateOfBirth", "Date of birth must be a real date, for example 1995-08-15 or 15/08/1995.");
  const joiningForCompare = joiningDate || todayIso();
  if (leavingDate && joiningForCompare && leavingDate < joiningForCompare) fail("leavingDate", "Leaving date cannot be earlier than the joining date.");
  if (dateOfBirth) {
    if (!rules.isAdultDateOfBirth(dateOfBirth)) fail("dateOfBirth", `Employee must be between ${rules.LIMITS.MIN_AGE} and ${rules.LIMITS.MAX_AGE} years old.`);
    else if (dateOfBirth > joiningForCompare) fail("dateOfBirth", "Date of birth cannot be after the joining date.");
  }

  if (address && (!rules.isSafeText(address) || address.length > 500)) fail("address", "Address must be at most 500 characters without < or >.");

  // Bank account (required, like the form)
  const accountHolderName = collapse(cell(row.accountHolderName));
  const bankName = cell(row.bankName);
  const accountNumber = cell(row.accountNumber).replace(/\s/g, "");
  const ifscCode = cell(row.ifscCode).toUpperCase();
  const bankBranch = cell(row.bankBranch);
  if (!accountHolderName) fail("accountHolderName", "Account holder name is required.");
  else if (!rules.isPersonName(accountHolderName)) fail("accountHolderName", "Account holder name may contain only letters, spaces, apostrophes, hyphens and dots.");
  if (!bankName) fail("bankName", "Bank name is required.");
  else if (!BANK_NAME_RE.test(bankName)) fail("bankName", "Bank name can have only letters (2 to 60 characters).");
  if (!accountNumber) fail("accountNumber", "Account number is required.");
  else if (!ACCOUNT_RE.test(accountNumber)) fail("accountNumber", "Account number must be 9 to 18 digits." + (looksLikeScientific(accountNumber) ? EXCEL_HINT : ""));
  if (!ifscCode) fail("ifscCode", "IFSC code is required.");
  else if (!IFSC_RE.test(ifscCode)) fail("ifscCode", "IFSC code must be 11 characters, for example HDFC0001234.");
  if (bankBranch && (!rules.isSafeText(bankBranch) || bankBranch.length > 100)) fail("bankBranch", "Bank branch must be at most 100 characters without < or >.");

  // Government ID (required, like the form). The file is added later.
  const idTypeRaw = cell(row.idType);
  const idType = ID_TYPE_ALIASES[idTypeRaw.toUpperCase().replace(/[\s-]+/g, "_")] || "";
  const idNumber = normalizeIdNumber(row.idNumber);
  if (!idTypeRaw) fail("idType", `ID type is required (${Object.keys(GOV_ID_TYPES).join(", ")}).`);
  else if (!idType) fail("idType", `ID type "${idTypeRaw}" is not known. Use one of: ${Object.keys(GOV_ID_TYPES).join(", ")}.`);
  if (!idNumber) fail("idNumber", "ID number is required.");
  else if (idType && !GOV_ID_TYPES[idType].re.test(idNumber)) {
    fail("idNumber", `Not a valid ${GOV_ID_TYPES[idType].label} number (${GOV_ID_TYPES[idType].hint}).` + (looksLikeScientific(cell(row.idNumber)) ? EXCEL_HINT : ""));
  }

  const dto = {
    name,
    mobile,
    email,
    address,
    branchId: branch ? String(branch._id) : undefined,
    ...(joiningDate ? { joiningDate } : {}),
    ...(leavingDate ? { leavingDate } : {}),
    dateOfBirth: dateOfBirth || null,
    bankDetails: { accountHolderName, accountNumber, ifscCode, bankName, bankBranch },
    govId: { idType, idNumber },
  };
  return { errors, dto, label: { name, mobile, branch: branch ? branch.name : cell(row.branch) } };
}

async function loadBranches() {
  return Branch.find({}).select("name code").lean();
}

/** Validates every row, including duplicates against saved employees and against earlier rows of the same file. */
async function validateRows(rows, authContext) {
  const branches = await loadBranches();
  const checked = rows.map((raw) => validateRow(raw, { branches, authContext }));

  const mobiles = [...new Set(checked.map((c) => c.dto.mobile).filter(Boolean))];
  const emails = [...new Set(checked.map((c) => c.dto.email).filter(Boolean))];
  const or = [];
  if (mobiles.length) or.push({ mobile: { $in: mobiles } });
  if (emails.length) or.push({ email: { $in: emails } });
  const saved = or.length ? await Employee.find({ $or: or }).select("name mobile email employeeCode").lean() : [];
  const savedByMobile = new Map(saved.map((e) => [e.mobile, e]));
  const savedByEmail = new Map(saved.filter((e) => e.email).map((e) => [e.email, e]));

  const seenMobile = new Map();
  const seenEmail = new Map();
  checked.forEach((c, i) => {
    const { mobile, email } = c.dto;
    const rowNo = (n) => (rows[n] && rows[n].__row) || n + 2;
    if (mobile) {
      const dup = savedByMobile.get(mobile);
      if (dup) c.errors.push({ field: "mobile", message: `An employee with this mobile number already exists (${dup.employeeCode}, ${dup.name}).` });
      else if (seenMobile.has(mobile)) c.errors.push({ field: "mobile", message: `Same mobile number as row ${rowNo(seenMobile.get(mobile))} in this file.` });
      else seenMobile.set(mobile, i);
    }
    if (email) {
      const dup = savedByEmail.get(email);
      if (dup) c.errors.push({ field: "email", message: `An employee with this email already exists (${dup.employeeCode}, ${dup.name}).` });
      else if (seenEmail.has(email)) c.errors.push({ field: "email", message: `Same email as row ${rowNo(seenEmail.get(email))} in this file.` });
      else seenEmail.set(email, i);
    }
  });
  return checked;
}

const rowNumberOf = (raw, index) => {
  const n = raw && Number.isInteger(raw.__row) && raw.__row > 0 ? raw.__row : null;
  return n || index + 2; // the header is line 1
};

/**
 * { rows, dryRun } -> { dryRun, total, validCount, createdCount, failedCount, results }
 * results[i] = { rowNumber, name, mobile, branch, status: "valid" | "created" | "failed", errors, employeeCode? }
 */
async function run({ rows, dryRun = false } = {}, authContext = {}) {
  if (!Array.isArray(rows) || rows.length === 0) throw ApiError.badRequest("Send at least one row.");
  const limit = dryRun ? MAX_ROWS_VALIDATE : MAX_ROWS_IMPORT;
  if (rows.length > limit) {
    throw ApiError.badRequest(`Too many rows in one request (${rows.length}). The most allowed is ${limit}${dryRun ? "" : "; the screen sends the file in smaller parts"}.`);
  }

  const checked = await validateRows(rows, authContext);
  const results = checked.map((c, i) => ({
    rowNumber: rowNumberOf(rows[i], i),
    ...c.label,
    status: c.errors.length ? "failed" : "valid",
    errors: c.errors,
  }));

  if (!dryRun) {
    for (let i = 0; i < checked.length; i += 1) {
      if (checked[i].errors.length) continue;
      try {
        const employee = await employeeService.createEmployee(checked[i].dto, authContext.userId, authContext);
        results[i].status = "created";
        results[i].employeeCode = employee.employeeCode;
        results[i].employeeId = String(employee._id);
      } catch (err) {
        results[i].status = "failed";
        results[i].errors = [{ field: "", message: err.message || "The employee could not be saved." }];
      }
    }
  }

  const count = (status) => results.filter((r) => r.status === status).length;
  return {
    dryRun: Boolean(dryRun),
    total: results.length,
    validCount: count("valid"),
    createdCount: count("created"),
    failedCount: count("failed"),
    results,
  };
}

module.exports = { run, validateRow, parseDate, normalizeMobile, MAX_ROWS_VALIDATE, MAX_ROWS_IMPORT };
