const employeeService = require("../services/employee.service");
const employeeBulkImportService = require("../services/employeeBulkImport.service");
const {
  CreateEmployeeDto,
  UpdateEmployeeDto,
  DeactivateEmployeeDto,
} = require("../models/EmployeeDto");
const { asyncHandler, ResponseHelper } = require("../../../utils");
const { getAuthContext } = require("../../../utils/helpers/authContext.helper");

/**
 * POST /api/employees
 */
const createEmployee = asyncHandler(async (req, res) => {
  const authContext = getAuthContext(req);
  const dto = CreateEmployeeDto.fromRequest(req);
  const employee = await employeeService.createEmployee(dto, authContext.userId, authContext);
  return ResponseHelper.created(res, employeeService.toPublic(employee), "Employee onboarded successfully.");
});

/**
 * POST /api/employees/bulk
 * Body: { rows: [{ name, mobile, branch, ... }], dryRun?: boolean }.
 * dryRun only checks the rows; otherwise every valid row is created and each row gets its own result.
 */
const bulkImportEmployees = asyncHandler(async (req, res) => {
  const authContext = getAuthContext(req);
  const dryRun = (req.body || {}).dryRun === true;
  const result = await employeeBulkImportService.run({ rows: (req.body || {}).rows, dryRun }, authContext);
  const message = dryRun
    ? `${result.validCount} of ${result.total} rows are ready to import.`
    : `${result.createdCount} employee(s) imported, ${result.failedCount} row(s) not imported.`;
  return ResponseHelper.success(res, result, message);
});

/**
 * GET /api/employees
 */
const getEmployees = asyncHandler(async (req, res) => {
  const authContext = getAuthContext(req);

  const clientFilters = {};
  if (typeof req.query.status === "string" && req.query.status.trim()) {
    clientFilters.employmentStatus = req.query.status.trim().toUpperCase();
  }
  if (typeof req.query.employmentStatus === "string" && req.query.employmentStatus.trim()) {
    clientFilters.employmentStatus = req.query.employmentStatus.trim().toUpperCase();
  }
  if (typeof req.query.q === "string" && req.query.q.trim()) {
    clientFilters.search = req.query.q.trim();
  } else if (typeof req.query.search === "string" && req.query.search.trim()) {
    clientFilters.search = req.query.search.trim();
  }

  // Opt-in filters used by the Employees screen. They have their own names so other
  // screens that send branchId to this endpoint keep behaving as before.
  const idParam = (value) => (typeof value === "string" && value.trim() ? value.trim() : undefined);
  const roleId = idParam(req.query.roleId);
  const filterBranchId = idParam(req.query.filterBranchId);
  if (roleId) clientFilters.roleId = roleId;
  if (filterBranchId) clientFilters.branchId = filterBranchId;

  const pagination = {
    page: Math.max(1, parseInt(req.query.page, 10) || 1),
    limit: Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 50)),
  };

  const result = await employeeService.getEmployees(
    { scopeFilter: authContext.scopeFilter, clientFilters },
    pagination,
    authContext
  );
  return ResponseHelper.success(res, result, "Employees retrieved successfully.");
});

/**
 * GET /api/employees/roles
 * Roles that can be given to an employee (master default "Employee Roles").
 */
const { publicCatalog } = require("../../auth/constants/pageCatalog");

const getRoleOptions = asyncHandler(async (req, res) => {
  const authContext = getAuthContext(req);
  const roles = await employeeService.getRoleOptions(authContext);
  return ResponseHelper.success(res, roles, "Employee roles retrieved successfully.");
});

/**
 * GET /api/employees/page-catalog: menu items that can be ticked for an employee
 */
const getPageCatalog = asyncHandler(async (req, res) => {
  const groups = publicCatalog();
  return ResponseHelper.success(res, groups, "Page catalogue retrieved successfully.");
});

/**
 * GET /api/employees/:id
 */
const getEmployeeById = asyncHandler(async (req, res) => {
  const authContext = getAuthContext(req);
  const employee = await employeeService.getEmployeeById(req.params.id, authContext);
  return ResponseHelper.success(res, employee, "Employee details retrieved successfully.");
});

/**
 * PATCH /api/employees/:id
 */
const updateEmployee = asyncHandler(async (req, res) => {
  const authContext = getAuthContext(req);
  const dto = UpdateEmployeeDto.fromRequest(req);
  const updated = await employeeService.updateEmployee(req.params.id, dto, authContext.userId, authContext);
  return ResponseHelper.success(res, employeeService.toPublic(updated), "Employee updated successfully.");
});

/**
 * POST /api/employees/:id/deactivate
 */
const deactivateEmployee = asyncHandler(async (req, res) => {
  const authContext = getAuthContext(req);
  const dto = DeactivateEmployeeDto.fromRequest(req);
  const result = await employeeService.deactivateEmployee(req.params.id, dto, authContext);
  return ResponseHelper.success(
    res,
    result,
    "Employee deactivated and linked user disabled successfully."
  );
});

/**
 * POST /api/employees/:id/password
 */
const resetLoginPassword = asyncHandler(async (req, res) => {
  const authContext = getAuthContext(req);
  await employeeService.resetLoginPassword(req.params.id, (req.body || {}).password, authContext);
  return ResponseHelper.success(res, null, "Password updated successfully.");
});

/**
 * POST /api/employees/:id/id-proof  (multipart, field "file")
 */
const uploadIdProof = asyncHandler(async (req, res) => {
  const authContext = getAuthContext(req);
  const employee = await employeeService.saveIdProofFile(req.params.id, req.file, authContext);
  return ResponseHelper.success(res, employeeService.toPublic(employee), "ID proof uploaded successfully.");
});

module.exports = {
  uploadIdProof,
  resetLoginPassword,
  createEmployee,
  bulkImportEmployees,
  getEmployees,
  getRoleOptions,
  getPageCatalog,
  getEmployeeById,
  updateEmployee,
  deactivateEmployee,
};
