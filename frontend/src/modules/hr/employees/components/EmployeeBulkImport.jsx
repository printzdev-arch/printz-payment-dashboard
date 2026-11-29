import React, { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Upload } from "lucide-react";
import employeesApi from "../api/employeesApi";
import {
  ACCEPTED_FILES,
  CSV_COLUMNS,
  MAX_CSV_ROWS,
  buildErrorReportCsv,
  buildTemplateCsv,
  downloadCsv,
  downloadFile,
  failedRowsWithMessages,
  parseEmployeeFile,
} from "./employeeCsv";
import { XLSX_MIME, buildEmployeesXlsx } from "./employeeXlsx";

/**
 * Bulk import of employees from an Excel or CSV file (a tab of the Add employee dialog).
 *
 * The Excel template has dropdowns for the branch and the ID type (a CSV cannot), and keeps long numbers as typed.
 *
 * 1. The file is read in the browser and every row is checked by the server (nothing is saved yet).
 * 2. The preview shows which rows are ready and what is wrong with the others.
 * 3. Only the ready rows are imported, a few at a time, with a progress bar. Rows with problems are skipped and
 *    can be downloaded as an error report (the same CSV plus an "error" column) to fix and upload again.
 *
 * Uploading the same file twice is safe: employees that already exist are reported as duplicates, not added again.
 */

const IMPORT_CHUNK = 10;
const PREVIEW_LIMIT = 300;
const DONE_LIST_LIMIT = 50;

const errorMessage = (e, fallback) => e?.response?.data?.message || e?.message || fallback;
const problemText = (r) => (r.errors || []).map((e) => (e.field ? `${e.field}: ${e.message}` : e.message)).join(" | ");

export default function EmployeeBulkImport({ branches = [], onImported, onBusyChange, onClose }) {
  const [stage, setStage] = useState("pick"); // pick | checking | preview | importing | done
  const [fileName, setFileName] = useState("");
  const [rows, setRows] = useState([]);
  const [unknownColumns, setUnknownColumns] = useState([]);
  const [error, setError] = useState("");
  const [check, setCheck] = useState(null);
  const [onlyProblems, setOnlyProblems] = useState(true);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [outcome, setOutcome] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [source, setSource] = useState("csv"); // what the file was: "csv" or "xlsx" (the error report follows it)
  const [preparing, setPreparing] = useState(false); // the Excel template is being made
  const fileInput = useRef(null);

  const busy = stage === "checking" || stage === "importing";
  useEffect(() => {
    onBusyChange?.(busy);
    return () => onBusyChange?.(false);
  }, [busy, onBusyChange]);

  const reset = () => {
    setStage("pick");
    setFileName("");
    setRows([]);
    setUnknownColumns([]);
    setError("");
    setCheck(null);
    setOutcome(null);
    setProgress({ done: 0, total: 0 });
  };

  const handleFile = async (file) => {
    if (!file) return;
    setError("");
    setFileName(file.name);
    setStage("checking");
    const parsed = await parseEmployeeFile(file);
    if (parsed.error) {
      setError(parsed.error);
      setStage("pick");
      return;
    }
    try {
      const result = await employeesApi.bulkImport(parsed.rows, { dryRun: true });
      setSource(parsed.source);
      setRows(parsed.rows);
      setUnknownColumns(parsed.unknownColumns || []);
      setCheck(result);
      setOnlyProblems(result.failedCount > 0);
      setStage("preview");
    } catch (e) {
      setError(errorMessage(e, "The file could not be checked. Please try again."));
      setStage("pick");
    }
  };

  const pickFile = (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = "";
    handleFile(file);
  };

  const startImport = async () => {
    const readyRows = new Set(check.results.filter((r) => r.status === "valid").map((r) => r.rowNumber));
    const toSend = rows.filter((r) => readyRows.has(r.__row));
    const results = check.results.filter((r) => r.status === "failed"); // not sent: they failed the check
    setProgress({ done: 0, total: toSend.length });
    setStage("importing");

    for (let i = 0; i < toSend.length; i += IMPORT_CHUNK) {
      const chunk = toSend.slice(i, i + IMPORT_CHUNK);
      try {
        const res = await employeesApi.bulkImport(chunk);
        results.push(...res.results);
      } catch (e) {
        const message = `Not confirmed: ${errorMessage(e, "the request failed")}. Upload the file again to see which employees were saved.`;
        chunk.forEach((r) => results.push({ rowNumber: r.__row, name: r.name, mobile: r.mobile, branch: r.branch, status: "failed", errors: [{ field: "", message }] }));
      }
      setProgress({ done: Math.min(i + IMPORT_CHUNK, toSend.length), total: toSend.length });
    }

    results.sort((a, b) => a.rowNumber - b.rowNumber);
    const createdCount = results.filter((r) => r.status === "created").length;
    setOutcome({ results, createdCount, failedCount: results.length - createdCount });
    setStage("done");
    if (createdCount > 0) onImported?.(createdCount);
  };

  const branchNames = useMemo(() => branches.map((b) => b.name).filter(Boolean), [branches]);

  const downloadCsvTemplate = () => downloadCsv(buildTemplateCsv(branchNames[0]), "employees_template.csv");

  const downloadExcelTemplate = async () => {
    setError("");
    setPreparing(true);
    try {
      downloadFile(await buildEmployeesXlsx({ branchNames }), "employees_template.xlsx", XLSX_MIME);
    } catch (e) {
      setError(`The Excel template could not be made: ${e.message}. You can use the CSV template instead.`);
    } finally {
      setPreparing(false);
    }
  };

  // The report is in the same kind of file that was uploaded, so it can be corrected and uploaded again
  const downloadErrors = async (results) => {
    if (source !== "xlsx") return downloadCsv(buildErrorReportCsv(rows, results), "employees_not_imported.csv");
    try {
      const failed = failedRowsWithMessages(rows, results);
      const data = await buildEmployeesXlsx({ branchNames, rows: failed.map((f) => f.row), errors: failed.map((f) => f.message) });
      downloadFile(data, "employees_not_imported.xlsx", XLSX_MIME);
    } catch (e) {
      downloadCsv(buildErrorReportCsv(rows, results), "employees_not_imported.csv");
    }
  };

  const visibleRows = useMemo(() => {
    if (!check) return [];
    const list = onlyProblems ? check.results.filter((r) => r.status === "failed") : check.results;
    return list.slice(0, PREVIEW_LIMIT);
  }, [check, onlyProblems]);

  /* ----------------------------------------------------------------------------------------- pick / checking */
  if (stage === "pick" || stage === "checking") {
    return (
      <div className="emp-bulk">
        <div className="emp-modal-body">
          <ol className="emp-bulk-steps">
            <li>
              Download the <strong>Excel template</strong> and fill in one employee per row (the branch and ID type are dropdowns). Delete the example row.
              A CSV template is there too, but a CSV cannot have dropdowns.
            </li>
            <li>Upload the file here (.xlsx or .csv). Every row is checked before anything is saved.</li>
            <li>Import the rows that are ready. Rows with problems are skipped and can be downloaded to fix.</li>
          </ol>

          <div
            className={`emp-bulk-drop${dragging ? " is-dragging" : ""}`}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              if (!busy) handleFile(e.dataTransfer.files && e.dataTransfer.files[0]);
            }}
          >
            <FileSpreadsheet size={30} aria-hidden="true" />
            {stage === "checking" ? (
              <strong>Checking {fileName}…</strong>
            ) : (
              <>
                <strong>Drop your Excel or CSV file here</strong>
                <span>or</span>
              </>
            )}
            <div className="emp-bulk-drop-actions">
              <button type="button" className="emp-btn" onClick={downloadExcelTemplate} disabled={busy || preparing}>
                <Download size={15} /> {preparing ? "Preparing…" : "Download Excel template"}
              </button>
              <button type="button" className="emp-btn" onClick={downloadCsvTemplate} disabled={busy}>
                <Download size={15} /> Download CSV template
              </button>
              <button type="button" className="emp-btn emp-btn-primary" onClick={() => fileInput.current && fileInput.current.click()} disabled={busy}>
                <Upload size={15} /> {stage === "checking" ? "Checking…" : "Upload file"}
              </button>
              <input ref={fileInput} type="file" accept={ACCEPTED_FILES} hidden onChange={pickFile} />
            </div>
          </div>

          {error && (
            <div className="emp-bulk-alert emp-bulk-alert-error" role="alert">
              <AlertTriangle size={16} /> <span>{error}</span>
            </div>
          )}

          <details className="emp-bulk-columns">
            <summary>What goes in each column</summary>
            <div className="emp-bulk-columns-wrap">
              <table className="emp-bulk-table">
                <thead>
                  <tr>
                    <th>Column</th>
                    <th>Needed</th>
                    <th>What to enter</th>
                  </tr>
                </thead>
                <tbody>
                  {CSV_COLUMNS.map((c) => (
                    <tr key={c.key}>
                      <td><code>{c.key}</code></td>
                      <td>{c.required ? "Yes" : "No"}</td>
                      <td>{c.help}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>

          <p className="emp-hint emp-bulk-note">
            Up to {MAX_CSV_ROWS} employees per file. The ID proof file and a login are not part of the file: after importing, open each employee
            (pencil icon) to upload the ID proof and use the key icon to create a login. Employees get their role and pages in Role Setup, as usual.
          </p>
        </div>
        <div className="emp-modal-footer">
          <button type="button" className="emp-btn" onClick={onClose} disabled={busy}>Close</button>
        </div>
      </div>
    );
  }

  /* ----------------------------------------------------------------------------------------- preview */
  if (stage === "preview" && check) {
    const ready = check.validCount;
    const problems = check.failedCount;
    return (
      <div className="emp-bulk">
        <div className="emp-modal-body">
          <div className="emp-bulk-summary">
            <span className="emp-bulk-file"><FileSpreadsheet size={15} /> {fileName}</span>
            <span className="emp-bulk-chip">{check.total} rows</span>
            <span className="emp-bulk-chip emp-bulk-chip-ok"><CheckCircle2 size={13} /> {ready} ready</span>
            {problems > 0 && <span className="emp-bulk-chip emp-bulk-chip-bad"><AlertTriangle size={13} /> {problems} with problems</span>}
          </div>

          {unknownColumns.length > 0 && (
            <div className="emp-bulk-alert emp-bulk-alert-warn">
              <AlertTriangle size={16} /> <span>These columns are not used and were ignored: {unknownColumns.join(", ")}.</span>
            </div>
          )}
          {problems > 0 && (
            <div className="emp-bulk-alert emp-bulk-alert-warn">
              <AlertTriangle size={16} />
              <span>Rows with problems will be skipped. Fix them in your file (the error report has a column telling what is wrong) and upload them again.</span>
            </div>
          )}

          {problems > 0 && (
            <label className="emp-checkbox emp-bulk-filter">
              <input type="checkbox" checked={onlyProblems} onChange={(e) => setOnlyProblems(e.target.checked)} />
              Show only rows with problems
            </label>
          )}

          <div className="emp-bulk-table-wrap">
            <table className="emp-bulk-table">
              <thead>
                <tr>
                  <th>Row</th>
                  <th>Name</th>
                  <th>Mobile</th>
                  <th>Branch</th>
                  <th>Result</th>
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((r) => (
                  <tr key={r.rowNumber} className={r.status === "failed" ? "is-bad" : ""}>
                    <td className="emp-nowrap">{r.rowNumber}</td>
                    <td>{r.name || "-"}</td>
                    <td className="emp-nowrap">{r.mobile || "-"}</td>
                    <td className="emp-nowrap">{r.branch || "-"}</td>
                    <td>{r.status === "failed" ? <span className="emp-bulk-problem">{problemText(r)}</span> : <span className="emp-bulk-ready">Ready</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {(onlyProblems ? problems : check.total) > PREVIEW_LIMIT && (
            <p className="emp-hint">Showing the first {PREVIEW_LIMIT} rows. {problems > 0 ? "The error report lists every row with a problem." : ""}</p>
          )}
        </div>
        <div className="emp-modal-footer">
          <button type="button" className="emp-btn" onClick={reset}>Choose another file</button>
          {problems > 0 && (
            <button type="button" className="emp-btn" onClick={() => downloadErrors(check.results)}>
              <Download size={15} /> Download error report
            </button>
          )}
          <button type="button" className="emp-btn emp-btn-primary" onClick={startImport} disabled={ready === 0}>
            {ready === 0 ? "Nothing to import" : `Import ${ready} employee${ready === 1 ? "" : "s"}`}
          </button>
        </div>
      </div>
    );
  }

  /* ----------------------------------------------------------------------------------------- importing */
  if (stage === "importing") {
    const pct = progress.total ? Math.round((progress.done / progress.total) * 100) : 0;
    return (
      <div className="emp-bulk">
        <div className="emp-modal-body emp-bulk-progress">
          <strong>Importing employees…</strong>
          <div className="emp-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
            <div style={{ width: `${pct}%` }} />
          </div>
          <span className="emp-hint">{progress.done} of {progress.total} done. Please keep this window open.</span>
        </div>
      </div>
    );
  }

  /* ----------------------------------------------------------------------------------------- done */
  if (stage === "done" && outcome) {
    const failed = outcome.results.filter((r) => r.status === "failed");
    return (
      <div className="emp-bulk">
        <div className="emp-modal-body">
          <div className={`emp-bulk-alert ${outcome.createdCount > 0 ? "emp-bulk-alert-ok" : "emp-bulk-alert-warn"}`}>
            {outcome.createdCount > 0 ? <CheckCircle2 size={18} /> : <AlertTriangle size={18} />}
            <span>
              <strong>{outcome.createdCount} employee{outcome.createdCount === 1 ? "" : "s"} imported.</strong>{" "}
              {failed.length > 0 ? `${failed.length} row${failed.length === 1 ? " was" : "s were"} not imported.` : "Every row was imported."}
            </span>
          </div>

          {failed.length > 0 && (
            <>
              <div className="emp-bulk-table-wrap">
                <table className="emp-bulk-table">
                  <thead>
                    <tr>
                      <th>Row</th>
                      <th>Name</th>
                      <th>Why it was not imported</th>
                    </tr>
                  </thead>
                  <tbody>
                    {failed.slice(0, DONE_LIST_LIMIT).map((r) => (
                      <tr key={r.rowNumber} className="is-bad">
                        <td className="emp-nowrap">{r.rowNumber}</td>
                        <td>{r.name || "-"}</td>
                        <td><span className="emp-bulk-problem">{problemText(r)}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {failed.length > DONE_LIST_LIMIT && <p className="emp-hint">Showing the first {DONE_LIST_LIMIT}. The error report lists all {failed.length}.</p>}
            </>
          )}
          {outcome.createdCount > 0 && (
            <p className="emp-hint emp-bulk-note">
              Next: open each new employee (pencil icon) to upload the ID proof file, set their role and pages in Role Setup, then create a login if they need one.
            </p>
          )}
        </div>
        <div className="emp-modal-footer">
          {failed.length > 0 && (
            <button type="button" className="emp-btn" onClick={() => downloadErrors(outcome.results)}>
              <Download size={15} /> Download error report
            </button>
          )}
          <button type="button" className="emp-btn" onClick={reset}>Import another file</button>
          <button type="button" className="emp-btn emp-btn-primary" onClick={onClose}>Done</button>
        </div>
      </div>
    );
  }

  return null;
}
