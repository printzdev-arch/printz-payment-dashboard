import Papa from "papaparse";

/**
 * File helpers for the bulk employee import: the column list, the downloadable CSV template, reading an uploaded
 * file (CSV or Excel), and the error report. The rules for each value are checked by the server (same as the Add
 * employee form). The Excel template with dropdowns is built in employeeXlsx.js.
 */

export const MAX_CSV_ROWS = 500;
export const MAX_CSV_BYTES = 2 * 1024 * 1024;
export const MAX_XLSX_BYTES = 5 * 1024 * 1024;
export const ACCEPTED_FILES = ".xlsx,.xls,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel";

// key = what the server reads. aliases = other header names that are understood (compared without case, spaces or symbols).
export const CSV_COLUMNS = [
  { key: "name", required: true, example: "Sample Employee", help: "Full name, letters only", aliases: ["fullname", "employeename"] },
  { key: "mobile", required: true, example: "9000000000", help: "10 digits (+91 and spaces are fine)", aliases: ["mobilenumber", "phone", "phonenumber", "contact"] },
  { key: "email", required: false, example: "sample.employee@example.com", help: "Optional", aliases: ["emailid", "emailaddress"] },
  { key: "branch", required: true, example: "", help: "Branch name or code, as in the Branches list", aliases: ["branchname", "branchcode"] },
  { key: "joiningDate", required: false, example: "2026-04-01", help: "YYYY-MM-DD or DD/MM/YYYY. Blank = today", aliases: ["dateofjoining", "doj"] },
  { key: "leavingDate", required: false, example: "", help: "Optional, same formats", aliases: ["dateofleaving"] },
  { key: "dateOfBirth", required: false, example: "1995-08-15", help: "Optional, 18 to 100 years old", aliases: ["dob", "birthdate"] },
  { key: "address", required: false, example: "12 MG Road, Bengaluru", help: "Optional", aliases: [] },
  { key: "accountHolderName", required: true, example: "Sample Employee", help: "Name on the bank account", aliases: ["accountholder"] },
  { key: "bankName", required: true, example: "State Bank of India", help: "Letters only", aliases: [] },
  { key: "accountNumber", required: true, example: "123456789012", help: "9 to 18 digits. Format the column as Text in Excel", aliases: ["accountno", "bankaccountnumber"] },
  { key: "ifscCode", required: true, example: "SBIN0001234", help: "11 characters", aliases: ["ifsc"] },
  { key: "bankBranch", required: false, example: "MG Road", help: "Optional", aliases: [] },
  { key: "idType", required: true, example: "AADHAAR", help: "AADHAAR, PAN, VOTER_ID, DRIVING_LICENCE or PASSPORT", aliases: ["governmentidtype", "govidtype"] },
  { key: "idNumber", required: true, example: "123412341234", help: "In the format of the ID type. Format the column as Text", aliases: ["governmentidnumber", "govidnumber"] },
];

// The marker some programs put at the start of a UTF-8 file. Excel needs it to read non-English letters in a CSV.
const BOM = String.fromCharCode(0xfeff);
const stripBom = (s) => (s.charCodeAt(0) === 0xfeff ? s.slice(1) : s);

const squash = (s) => stripBom(String(s || "")).toLowerCase().replace(/[^a-z0-9]/g, "");
const HEADER_TO_KEY = new Map();
CSV_COLUMNS.forEach((c) => {
  HEADER_TO_KEY.set(squash(c.key), c.key);
  c.aliases.forEach((a) => HEADER_TO_KEY.set(a, c.key));
});

/** The CSV template: a header row and one example row (the server refuses that example row, so it cannot be imported). */
export function buildTemplateCsv(branchName = "") {
  const example = CSV_COLUMNS.map((c) => (c.key === "branch" ? branchName || "Your branch name" : c.example));
  return BOM + Papa.unparse({ fields: CSV_COLUMNS.map((c) => c.key), data: [example] }, { newline: "\r\n" });
}

/** Saves text (a string) or binary data as a file download. */
export function downloadFile(data, fileName, mimeType = "text/csv;charset=utf-8;") {
  const blob = new Blob([data], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.style.visibility = "hidden";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export const downloadCsv = (text, fileName) => downloadFile(text, fileName, "text/csv;charset=utf-8;");

/**
 * Turns the cells of a file (a list of records, the first one is the header) into rows for the server.
 * `firstRowNumber` is the spreadsheet row of the header (1 for a CSV), so each row can report where it came from.
 */
function recordsToRows(records, firstRowNumber = 1) {
  if (records.length === 0) return { error: "The file is empty." };

  const headers = records[0].map((h) => HEADER_TO_KEY.get(squash(h)) || null);
  const unknownColumns = records[0].filter((h, i) => !headers[i] && String(h || "").trim() !== "").map((h) => stripBom(String(h)).trim());
  const present = new Set(headers.filter(Boolean));
  const missingColumns = CSV_COLUMNS.filter((c) => c.required && !present.has(c.key)).map((c) => c.key);
  if (missingColumns.length) {
    return { error: `These required columns are missing: ${missingColumns.join(", ")}. Download the template to see every column.`, unknownColumns, missingColumns };
  }

  const rows = [];
  records.slice(1).forEach((record, i) => {
    // A row with nothing in any column (an empty line at the end, for example) is skipped
    if (!record.some((v) => String(v || "").trim() !== "")) return;
    const row = { __row: firstRowNumber + 1 + i };
    headers.forEach((key, col) => {
      if (key && row[key] === undefined) row[key] = String(record[col] === undefined ? "" : record[col]).trim();
    });
    rows.push(row);
  });
  if (rows.length === 0) return { error: "The file has a header row but no employees." };
  if (rows.length > MAX_CSV_ROWS) return { error: `The file has ${rows.length} employees. Import up to ${MAX_CSV_ROWS} at a time: split it into smaller files.` };
  return { rows, unknownColumns, missingColumns: [] };
}

const pad2 = (n) => String(n).padStart(2, "0");

/** The text of one Excel cell, the way the server expects it. */
function excelCellText(XLSX, cell) {
  if (!cell || cell.v === undefined || cell.v === null) return "";
  if (cell.t === "n") {
    // A date typed into a normal (not Text) cell is stored as a number; turn it back into YYYY-MM-DD
    if (cell.z && XLSX.SSF.is_date(cell.z)) {
      const d = XLSX.SSF.parse_date_code(cell.v);
      if (d) return `${d.y}-${pad2(d.m)}-${pad2(d.d)}`;
    }
    // Excel keeps only 15 digits of a number: a longer account or ID number was already cut. Send it in the E-notation
    // form so the server refuses it and tells the user to format the column as Text.
    if (Math.abs(cell.v) >= 1e15) return cell.v.toExponential();
    return String(cell.v);
  }
  if (cell.t === "b") return cell.v ? "TRUE" : "FALSE";
  if (cell.t === "e") return "";
  return String(cell.v).trim();
}

async function readExcel(file) {
  const mod = await import("xlsx");
  const XLSX = mod.default || mod;
  const workbook = XLSX.read(await file.arrayBuffer(), { type: "array", cellNF: true });

  // The "Employees" sheet of the template, otherwise the first sheet that is not hidden
  const hidden = (index) => Boolean(workbook.Workbook && workbook.Workbook.Sheets && workbook.Workbook.Sheets[index] && workbook.Workbook.Sheets[index].Hidden);
  const named = workbook.SheetNames.find((n) => n.toLowerCase() === "employees");
  const sheetName = named || workbook.SheetNames.find((n, i) => !hidden(i));
  const sheet = sheetName && workbook.Sheets[sheetName];
  if (!sheet || !sheet["!ref"]) return { error: "The file is empty." };

  const range = XLSX.utils.decode_range(sheet["!ref"]);
  const records = [];
  for (let r = range.s.r; r <= range.e.r; r += 1) {
    const record = [];
    for (let c = range.s.c; c <= range.e.c; c += 1) record.push(excelCellText(XLSX, sheet[XLSX.utils.encode_cell({ r, c })]));
    records.push(record);
  }
  return recordsToRows(records, range.s.r + 1);
}

function readCsv(file) {
  return new Promise((resolve) => {
    Papa.parse(file, {
      header: false,
      skipEmptyLines: false,
      complete: (result) => resolve(recordsToRows(result.data || [], 1)),
      error: (err) => resolve({ error: `The file could not be read: ${err.message}` }),
    });
  });
}

/**
 * Reads an uploaded Excel (.xlsx / .xls) or CSV file.
 * Resolves to { rows, unknownColumns, missingColumns, source: "xlsx" | "csv" } or { error }.
 * Each row is { name, mobile, ..., __row } where __row is the row number in the file, as Excel shows it.
 */
export async function parseEmployeeFile(file) {
  if (!file) return { error: "Choose an Excel or CSV file." };
  const isExcel = /\.(xlsx|xls)$/i.test(file.name);
  const isCsv = /\.csv$/i.test(file.name) || (!isExcel && /csv/i.test(file.type || ""));
  if (!isExcel && !isCsv) return { error: "That file type is not supported. Upload the Excel template (.xlsx) or a .csv file." };
  if (file.size > (isExcel ? MAX_XLSX_BYTES : MAX_CSV_BYTES)) return { error: `The file is larger than ${isExcel ? 5 : 2} MB.` };

  try {
    const result = await (isExcel ? readExcel(file) : readCsv(file));
    return { ...result, source: isExcel ? "xlsx" : "csv" };
  } catch (e) {
    return { error: `The file could not be read: ${e.message}`, source: isExcel ? "xlsx" : "csv" };
  }
}

const guard = (v) => (/^[=@\t\r]/.test(String(v)) ? `'${v}` : v);

/** The not-imported rows with the message for each: [{ rowNumber, row, message }], used by both report formats. */
export function failedRowsWithMessages(sourceRows, results) {
  const byRow = new Map(sourceRows.map((r) => [r.__row, r]));
  return results
    .filter((r) => r.status === "failed")
    .map((r) => ({
      rowNumber: r.rowNumber,
      row: byRow.get(r.rowNumber) || {},
      message: (r.errors || []).map((e) => (e.field ? `${e.field}: ${e.message}` : e.message)).join(" | "),
    }));
}

/** CSV of the rows that were not imported: the original columns plus an "error" column, ready to fix and upload again. */
export function buildErrorReportCsv(sourceRows, results) {
  const fields = [...CSV_COLUMNS.map((c) => c.key), "error"];
  const data = failedRowsWithMessages(sourceRows, results).map(({ row, message }) => [...CSV_COLUMNS.map((c) => guard(row[c.key] === undefined ? "" : row[c.key])), message]);
  return BOM + Papa.unparse({ fields, data }, { newline: "\r\n" });
}
