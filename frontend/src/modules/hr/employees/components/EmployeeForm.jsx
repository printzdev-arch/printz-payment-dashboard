import React, { useState } from "react";
import {
  personNameError,
  mobileError,
  emailError,
  dateOfBirthError,
  dateRangeError,
  passwordError,
  onlyMobile,
  onlyPersonName,
} from "../../../../shared/utils/validation";
import BranchSelect from "../../../../shared/ui/selects/BranchSelect";
import { DateField } from "../../../../shared/ui/selects/CalendarSelect";
import SelectField from "../../../../shared/ui/selects/SelectField";
import { fileUrl } from "../../../sale-order/utils/format";
import { GOV_ID_TYPES, ID_FILE_ACCEPT, ID_FILE_MAX_BYTES, idTypeOf } from "./govIdTypes";

/**
 * Add / edit form for one employee. The same form serves both.
 * Only the person's details are entered here. Their role and pages are set in Role Setup.
 * A login is created afterwards (key icon on the Employees page) and only needs a password.
 */

const idOf = (ref) => (ref && typeof ref === "object" ? ref._id || ref.id || "" : ref || "");
const dateInput = (value) => (value ? String(value).slice(0, 10) : "");
const today = () => new Date().toISOString().slice(0, 10);

const IFSC_RE = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const ACCOUNT_RE = /^\d{9,18}$/;

const buildInitial = (employee, lockedBranchId) => ({
  name: employee?.name || "",
  mobile: employee?.mobile || "",
  email: employee?.email || "",
  branchId: String(idOf(employee?.branchId) || lockedBranchId || ""),
  joiningDate: dateInput(employee?.joiningDate) || today(),
  leavingDate: dateInput(employee?.leavingDate),
  dateOfBirth: dateInput(employee?.dateOfBirth),
  address: employee?.address || "",
  accountHolderName: employee?.bankDetails?.accountHolderName || "",
  accountNumber: "",
  confirmAccountNumber: "",
  ifscCode: employee?.bankDetails?.ifscCode || "",
  bankName: employee?.bankDetails?.bankName || "",
  bankBranch: employee?.bankDetails?.bankBranch || "",
  idType: employee?.govId?.idType || "",
  idNumber: "",
});

export default function EmployeeForm({
  employee = null,
  branches = [],
  roles = [],
  lockedBranchId = "",
  canCreateLogin = false,
  startWithLogin = false,
  saving = false,
  onSubmit,
  onCancel,
}) {
  const isEdit = Boolean(employee);
  const [values, setValues] = useState(() => buildInitial(employee, lockedBranchId));
  const [createLogin, setCreateLogin] = useState(startWithLogin);
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState({});
  const [idFile, setIdFile] = useState(null);

  // Role and pages come from Role Setup. A login can be created once the employee has pages to sign in with.
  const selectedRole = roles.find((r) => String(r._id || r.id) === String(idOf(employee?.roleId)));
  const hasRole = Boolean(idOf(employee?.roleId));
  const canSignIn = Array.isArray(employee?.pageAccess) ? employee.pageAccess.length > 0 : Boolean(selectedRole?.requiresLogin);
  // An employee that already has a login cannot be given a second one
  const loginAvailable = canCreateLogin && isEdit && !employee?.hasLogin && hasRole && canSignIn;
  // A new employee on a login role must get a login; when editing it stays optional
  const loginRequired = loginAvailable && !isEdit;
  const loginOn = loginRequired || (loginAvailable && createLogin);

  const set = (key) => (e) => {
    let value = e.target.value;
    if (key === "mobile") value = onlyMobile(value);
    if (key === "name") value = onlyPersonName(value);
    if (key === "accountHolderName") value = onlyPersonName(value);
    // Bank name: letters only (plus space & . ' -); branch may also have digits
    if (key === "bankName") value = value.replace(/[^A-Za-z .&'()-]/g, "").slice(0, 60);
    if (key === "bankBranch") value = value.replace(/[^A-Za-z0-9 .,&'()/-]/g, "").slice(0, 60);
    if (key === "accountNumber" || key === "confirmAccountNumber") value = value.replace(/\D/g, "").slice(0, 18);
    if (key === "idNumber") {
      const t = idTypeOf(values.idType);
      value = value.replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(0, t ? t.max : 16);
      if (t && t.digitsOnly) value = value.replace(/\D/g, "");
    }
    if (key === "ifscCode") value = value.replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(0, 11);
    setValues((prev) => {
      const next = { ...prev, [key]: value };
      return next;
    });
    setErrors((prev) => ({ ...prev, [key]: undefined }));
  };

  const validate = () => {
    const next = {};
    const nameMsg = personNameError(values.name, { label: "Employee name" });
    if (nameMsg) next.name = nameMsg;
    const mobileMsg = mobileError(values.mobile);
    if (mobileMsg) next.mobile = mobileMsg;
    const emailMsg = emailError(values.email, { required: false });
    if (emailMsg) next.email = emailMsg;
    if (!values.branchId) next.branchId = "Select a branch.";
    const leavingMsg = dateRangeError(values.joiningDate, values.leavingDate, "Leaving date");
    if (leavingMsg) next.leavingDate = leavingMsg;
    const dobMsg = dateOfBirthError(values.dateOfBirth);
    if (dobMsg) next.dateOfBirth = dobMsg;
    else if (values.dateOfBirth && values.joiningDate && values.dateOfBirth > values.joiningDate) {
      next.dateOfBirth = "Date of birth cannot be after the joining date.";
    }
    // Bank account is mandatory: holder, number, IFSC and bank name
    const hasSavedAccount = Boolean(employee?.bankDetails?.hasAccountNumber);
    {
      if (!values.accountHolderName.trim()) next.accountHolderName = "Enter the account holder name.";
      if (!values.accountNumber && !hasSavedAccount) next.accountNumber = "Enter the account number.";
      if (values.accountNumber && !ACCOUNT_RE.test(values.accountNumber)) next.accountNumber = "Account number must be 9 to 18 digits.";
      if (values.accountNumber && values.confirmAccountNumber !== values.accountNumber) next.confirmAccountNumber = "Account numbers do not match.";
      if (!IFSC_RE.test(values.ifscCode)) next.ifscCode = "IFSC must be 11 characters, for example HDFC0001234.";
      if (!values.bankName.trim()) next.bankName = "Enter the bank name.";
      else if (!/^[A-Za-z][A-Za-z .&'()-]{1,59}$/.test(values.bankName.trim())) next.bankName = "Bank name can have only letters (2 to 60).";
    }
    // Government ID proof: type, number and a file are required
    const hasSavedId = Boolean(employee?.govId?.hasIdNumber);
    const hasSavedFile = Boolean(employee?.govId?.fileUrl);
    const idT = idTypeOf(values.idType);
    if (!idT) next.idType = "Choose the ID type.";
    if (!values.idNumber && !hasSavedId) next.idNumber = "Enter the ID number.";
    else if (values.idNumber && idT && !idT.re.test(values.idNumber)) next.idNumber = `Not a valid ${idT.label} number (${idT.hint}).`;
    if (!idFile && !hasSavedFile) next.idFile = "Upload a photo or PDF of the ID.";
    if (loginOn) {
      const pwMsg = passwordError(password);
      if (pwMsg) next.password = pwMsg;
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const submit = (e) => {
    e.preventDefault();
    if (!validate()) return;

    const payload = {
      name: values.name.trim().replace(/\s+/g, " "),
      mobile: values.mobile.trim(),
      email: values.email.trim().toLowerCase(),
      branchId: values.branchId,
      dateOfBirth: values.dateOfBirth || null,
      address: values.address.trim(),
      leavingDate: values.leavingDate || null,
    };
    {
      payload.bankDetails = {
        accountHolderName: values.accountHolderName.trim().replace(/\s+/g, " "),
        ifscCode: values.ifscCode,
        bankName: values.bankName.trim(),
        bankBranch: values.bankBranch.trim(),
      };
      // Left blank when editing, the saved account number is kept
      if (values.accountNumber) payload.bankDetails.accountNumber = values.accountNumber;
    }
    payload.govId = { idType: values.idType };
    if (values.idNumber) payload.govId.idNumber = values.idNumber;
    // Joining date is set once, when the employee is created
    if (!isEdit) payload.joiningDate = values.joiningDate;

    onSubmit(payload, loginOn ? { password } : null, idFile);
  };

  const field = (key, label, input, { required = false, full = false, hint = "", hintClass = "" } = {}) => (
    <div className={`emp-field${full ? " full" : ""}`}>
      <label className={`emp-label${required ? " emp-required" : ""}`}>{label}</label>
      {input}
      {errors[key] ? <span className="emp-error">{errors[key]}</span> : hint ? <span className={`emp-hint ${hintClass}`}>{hint}</span> : null}
    </div>
  );

  // Live check while typing the account number twice
  // Red only once what is typed cannot lead to a match (a shorter, correct start stays neutral)
  const confirmState = !values.confirmAccountNumber ? "" : values.confirmAccountNumber === values.accountNumber ? "ok" : values.accountNumber.startsWith(values.confirmAccountNumber) ? "" : "bad";

  return (
    <form onSubmit={submit} noValidate>
      <div className="emp-modal-body">
        <div className="emp-form-grid">
          {field("name", "Full name", <input className="emp-input" value={values.name} onChange={set("name")} autoFocus />, { required: true })}
          {field("mobile", "Mobile", <input className="emp-input" inputMode="numeric" maxLength={10} value={values.mobile} onChange={set("mobile")} />, { required: true })}
          {field("email", "Email", <input className="emp-input" type="email" value={values.email} onChange={set("email")} />, {})}
          {field(
            "branchId",
            "Branch",
            <BranchSelect
              valueKey="id"
              branches={branches}
              value={values.branchId}
              placeholder="Select branch"
              disabled={Boolean(lockedBranchId)}
              onChange={set("branchId")}
            />,
            { required: true }
          )}

          {field("joiningDate", "Joining date", <DateField value={values.joiningDate} onChange={set("joiningDate")} disabled={isEdit} />, { required: true })}
          {field("leavingDate", "Leaving date", <DateField min={values.joiningDate || undefined} value={values.leavingDate} onChange={set("leavingDate")} />, { hint: "Leave empty while the person is still working." })}
          {field("dateOfBirth", "Date of birth", <DateField max={today()} value={values.dateOfBirth} onChange={set("dateOfBirth")} />)}
          {field("address", "Address", <input className="emp-input" value={values.address} onChange={set("address")} />, { full: true })}

          <div className="emp-form-section full">Bank account</div>
          {field("accountHolderName", "Account holder name", <input className="emp-input" value={values.accountHolderName} onChange={set("accountHolderName")} />, { required: true })}
          {field("bankName", "Bank name", <input className="emp-input" value={values.bankName} onChange={set("bankName")} />, { required: true })}
          {field(
            "accountNumber",
            "Account number",
            <input className="emp-input" inputMode="numeric" autoComplete="off" value={values.accountNumber} onChange={set("accountNumber")} placeholder={employee?.bankDetails?.accountNumberMasked || ""} />,
            { required: true, hint: employee?.bankDetails?.hasAccountNumber ? "Leave empty to keep the saved number." : "" }
          )}
          {field("confirmAccountNumber", "Confirm account number", <input className={`emp-input${confirmState ? ` emp-input-${confirmState}` : ""}`} inputMode="numeric" autoComplete="off" value={values.confirmAccountNumber} onChange={set("confirmAccountNumber")} />,
            {
              required: !employee?.bankDetails?.hasAccountNumber,
              hint: confirmState === "ok" ? "✓ Account numbers match" : confirmState === "bad" ? "Account numbers do not match" : "",
              hintClass: confirmState ? `emp-match-${confirmState}` : "",
            }
          )}
          {field("ifscCode", "IFSC code", <input className="emp-input" value={values.ifscCode} onChange={set("ifscCode")} placeholder="HDFC0001234" />, { required: true })}
          {field("bankBranch", "Bank branch", <input className="emp-input" value={values.bankBranch} onChange={set("bankBranch")} />)}

          <div className="emp-form-section full">Government ID proof</div>
          {field(
            "idType",
            "ID type",
            <SelectField
              searchable={false}
              value={values.idType}
              placeholder="Select ID type"
              options={GOV_ID_TYPES.map((t) => ({ value: t.value, label: t.label }))}
              onChange={(e) => {
                setValues((prev) => ({ ...prev, idType: e.target.value, idNumber: "" }));
                setErrors((prev) => ({ ...prev, idType: undefined, idNumber: undefined }));
              }}
            />,
            { required: true }
          )}
          {field(
            "idNumber",
            "ID number",
            <input
              className="emp-input"
              autoComplete="off"
              value={values.idNumber}
              onChange={set("idNumber")}
              placeholder={employee?.govId?.idNumberMasked || idTypeOf(values.idType)?.hint || ""}
            />,
            { required: true, hint: employee?.govId?.hasIdNumber ? "Leave empty to keep the saved number." : "" }
          )}
          {field(
            "idFile",
            "ID proof file",
            <div className="emp-file">
              <label className="emp-btn emp-file-btn">
                {idFile ? "Change file" : employee?.govId?.fileUrl ? "Replace file" : "Choose file"}
                <input
                  type="file"
                  accept={ID_FILE_ACCEPT}
                  hidden
                  onChange={(e) => {
                    const f = e.target.files && e.target.files[0];
                    e.target.value = "";
                    if (!f) return;
                    if (!ID_FILE_ACCEPT.split(",").includes(f.type)) return setErrors((p) => ({ ...p, idFile: "Only JPG, PNG or PDF files are allowed." }));
                    if (f.size > ID_FILE_MAX_BYTES) return setErrors((p) => ({ ...p, idFile: "The file must be 500 KB or smaller." }));
                    setIdFile(f);
                    setErrors((p) => ({ ...p, idFile: undefined }));
                  }}
                />
              </label>
              <span className="emp-file-name">
                {idFile ? (
                  idFile.name
                ) : employee?.govId?.fileUrl ? (
                  <a href={fileUrl(employee.govId.fileUrl)} target="_blank" rel="noreferrer">{employee.govId.fileName || "View saved file"}</a>
                ) : (
                  "JPG, PNG or PDF, up to 500 KB"
                )}
              </span>
            </div>,
            { required: true, full: true }
          )}

          {loginAvailable && (
            <div className="emp-login full">
              <label className="emp-checkbox">
                <input
                  type="checkbox"
                  checked={loginOn}
                  disabled={loginRequired}
                  onChange={(e) => setCreateLogin(e.target.checked)}
                />
                {loginRequired ? "Login required for this role (they sign in with their employee ID)" : "Create a login (they sign in with their employee ID)"}
              </label>
              {loginOn && (
                <div className="emp-field">
                  <input
                    className="emp-input"
                    type="password"
                    placeholder="Password (min 8 characters, upper, lower, number, symbol)"
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      setErrors((p) => ({ ...p, password: undefined }));
                    }}
                  />
                  {errors.password && <span className="emp-error">{errors.password}</span>}
                </div>
              )}
            </div>
          )}
          {isEdit && employee?.hasLogin && <span className="emp-hint emp-login full">This employee already has a login.</span>}
          {isEdit && !employee?.hasLogin && (!hasRole || !canSignIn) && (
            <span className="emp-hint emp-login full">
              {hasRole
                ? "This employee has no pages to sign in with. Tick pages in Role Setup to allow a login."
                : "Set this employee's role and pages in Role Setup before creating a login."}
            </span>
          )}
        </div>
      </div>
      <div className="emp-modal-footer">
        <button type="button" className="emp-btn" onClick={onCancel} disabled={saving}>Cancel</button>
        <button type="submit" className="emp-btn emp-btn-primary" disabled={saving}>
          {saving ? "Saving..." : isEdit ? "Save changes" : "Add employee"}
        </button>
      </div>
    </form>
  );
}
