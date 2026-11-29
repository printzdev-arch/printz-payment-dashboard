import { CSV_COLUMNS } from "./employeeCsv";

/**
 * The Excel (.xlsx) version of the bulk import template.
 *
 * A CSV file is only text, so it cannot have a dropdown. This workbook has one: the branch column offers the
 * branches of the company, and the ID type column offers the five ID types. Every column is formatted as Text, so
 * Excel keeps account numbers, ID numbers and dates exactly as typed (a CSV opened in Excel turns a 12-digit account
 * number into 1.23E+11).
 *
 * The same builder also makes the "not imported" report for an Excel upload: the rows that failed, with a column
 * telling what is wrong, ready to correct and upload again.
 *
 * exceljs is large, so it is only loaded when one of these files is made.
 */

export const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
export const DATA_SHEET = "Employees";
const LISTS_SHEET = "Lists";
const ID_TYPES = ["AADHAAR", "PAN", "VOTER_ID", "DRIVING_LICENCE", "PASSPORT"];
// Rows that get the dropdowns. The importer takes up to 500 employees, so the rows are prepared for exactly that many.
const DROPDOWN_ROWS = 500;

const GREEN = "FF16A34A";
const WHITE = "FFFFFFFF";
const GREY = "FF64748B";

/**
 * @param {object} options
 * @param {string[]} options.branchNames  names offered in the branch dropdown
 * @param {object[]} [options.rows]       rows to fill in (objects keyed by column), for a report
 * @param {string[]} [options.errors]     one message per row, written to an extra "error" column
 * @returns {Promise<ArrayBuffer>} the .xlsx file
 */
export async function buildEmployeesXlsx({ branchNames = [], rows = [], errors = null } = {}) {
  const mod = await import("exceljs");
  const ExcelJS = mod.default || mod;

  const wb = new ExcelJS.Workbook();
  wb.creator = "Printz";
  wb.created = new Date();

  const ws = wb.addWorksheet(DATA_SHEET, { views: [{ state: "frozen", ySplit: 1 }] });
  const lists = wb.addWorksheet(LISTS_SHEET, { state: "hidden" });
  const guide = wb.addWorksheet("Instructions");

  const withError = Array.isArray(errors);
  const keys = [...CSV_COLUMNS.map((c) => c.key), ...(withError ? ["error"] : [])];

  // Text format on whole columns, so anything typed into an empty row stays exactly as typed
  ws.columns = keys.map((key) => ({
    header: key,
    key,
    width: key === "error" ? 60 : Math.max(16, key.length + 6),
    style: { numFmt: "@" },
  }));
  const head = ws.getRow(1);
  head.height = 22;
  head.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: WHITE } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: cell.value === "error" ? "FFDC2626" : GREEN } };
    cell.alignment = { vertical: "middle" };
    cell.numFmt = "@";
  });

  if (rows.length > 0) {
    rows.forEach((row, i) => {
      const values = keys.map((key) => (key === "error" ? errors[i] || "" : row[key] === undefined ? "" : String(row[key])));
      ws.addRow(values).eachCell((cell) => {
        cell.numFmt = "@";
      });
    });
  } else {
    // One example row. The importer refuses it, so it cannot be imported by mistake.
    const example = ws.addRow(CSV_COLUMNS.map((c) => (c.key === "branch" ? branchNames[0] || "" : c.example)));
    example.eachCell((cell) => {
      cell.numFmt = "@";
      cell.font = { italic: true, color: { argb: GREY } };
    });
  }

  // Branch names live on a hidden sheet; the dropdown reads them from there (a list typed into the rule is limited to 255 characters)
  lists.getCell("A1").value = "Branches";
  lists.getCell("A1").font = { bold: true };
  branchNames.forEach((name, i) => {
    lists.getCell(i + 2, 1).value = name;
  });
  lists.getColumn(1).width = 30;

  const last = DROPDOWN_ROWS + 1;
  const columnLetter = (key) => ws.getColumn(key).letter;
  if (branchNames.length > 0) {
    ws.dataValidations.add(`${columnLetter("branch")}2:${columnLetter("branch")}${last}`, {
      type: "list",
      allowBlank: true,
      formulae: [`${LISTS_SHEET}!$A$2:$A$${branchNames.length + 1}`],
      showErrorMessage: true,
      errorStyle: "stop",
      errorTitle: "Branch",
      error: "Choose a branch from the list.",
      showInputMessage: true,
      promptTitle: "Branch",
      prompt: "Pick the branch from the list.",
    });
  }
  ws.dataValidations.add(`${columnLetter("idType")}2:${columnLetter("idType")}${last}`, {
    type: "list",
    allowBlank: true,
    formulae: [`"${ID_TYPES.join(",")}"`],
    showErrorMessage: true,
    errorStyle: "stop",
    errorTitle: "ID type",
    error: "Choose an ID type from the list.",
    showInputMessage: true,
    promptTitle: "ID type",
    prompt: "Pick the ID type from the list.",
  });

  // Instructions sheet
  guide.columns = [{ width: 22 }, { width: 10 }, { width: 70 }];
  guide.addRow(["How to fill in the Employees sheet"]).getCell(1).font = { bold: true, size: 14 };
  [
    "Fill in one employee per row on the Employees sheet. Delete the example row (in grey).",
    "Branch and ID type are dropdowns: click the cell and pick from the list.",
    "Dates: type them as 2026-04-01 or 01/04/2026. Leave the joining date blank to use today.",
    "Every column is formatted as Text, so long numbers (account number, ID number) are kept exactly as typed.",
    "Then upload this file in Employees > Add employee > Bulk import. Up to 500 employees per file.",
    "The ID proof file and a login are not part of this sheet: add them from the Employees screen afterwards.",
  ].forEach((line) => guide.addRow([line]));
  guide.addRow([]);
  const tableHead = guide.addRow(["Column", "Needed", "What to enter"]);
  tableHead.font = { bold: true };
  CSV_COLUMNS.forEach((c) => guide.addRow([c.key, c.required ? "Yes" : "No", c.help]));

  return wb.xlsx.writeBuffer();
}
