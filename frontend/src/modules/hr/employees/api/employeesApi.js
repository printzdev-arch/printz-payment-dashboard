import api from "../../../../shared/services/api";

/**
 * Employees API.
 * An Employee is a person who works for the company. A User is a login. They are separate:
 * an employee can exist without a login, and a login is created from an employee.
 */

// Responses come wrapped in { success, data } and some lists are nested one level deeper
const pickArray = (raw, ...keys) => {
  if (Array.isArray(raw)) return raw;
  for (const key of keys) {
    if (Array.isArray(raw?.[key])) return raw[key];
    if (Array.isArray(raw?.data?.[key])) return raw.data[key];
  }
  if (Array.isArray(raw?.data)) return raw.data;
  return [];
};

const clean = (params = {}) =>
  Object.fromEntries(Object.entries(params).filter(([, v]) => v !== "" && v !== null && v !== undefined));

export const employeesApi = {
  /** One page of employees. Returns { employees, total, page, pages }. */
  list: async (params = {}) => {
    const res = await api.get("/employees", { params: clean(params) });
    const body = res.data?.data || res.data || {};
    return {
      employees: pickArray(body, "employees", "items"),
      total: Number(body.total) || 0,
      page: Number(body.page) || 1,
      pages: Number(body.pages) || 1,
    };
  },

  /** Every employee matching the filters (the endpoint serves at most 100 per page). */
  listAll: async (params = {}) => {
    const all = [];
    for (let page = 1; page <= 20; page += 1) {
      const result = await employeesApi.list({ ...params, page, limit: 100 });
      all.push(...result.employees);
      if (page >= result.pages || result.employees.length === 0) break;
    }
    return all;
  },

  getById: async (id) => {
    const res = await api.get(`/employees/${id}`);
    return res.data?.data || res.data;
  },

  create: async (payload) => {
    const res = await api.post("/employees", payload);
    return res.data?.data || res.data;
  },

  /**
   * Bulk import from CSV rows. With dryRun the rows are only checked; otherwise every valid row is created.
   * Returns { dryRun, total, validCount, createdCount, failedCount, results: [{ rowNumber, name, status, errors, employeeCode }] }.
   * An import of a few rows can take a while on a slow connection, so the usual 30 s limit is raised.
   */
  bulkImport: async (rows, { dryRun = false } = {}) => {
    const res = await api.post("/employees/bulk", { rows, dryRun }, { timeout: 120000 });
    return res.data?.data || res.data;
  },

  /** Uploads the government ID proof file (JPG, PNG or PDF, up to 500 KB) for an employee. */
  uploadIdProof: async (id, file) => {
    const form = new FormData();
    form.append("file", file);
    const res = await api.post(`/employees/${id}/id-proof`, form, { headers: { "Content-Type": "multipart/form-data" } });
    return res.data?.data || res.data;
  },

  update: async (id, payload) => {
    const res = await api.patch(`/employees/${id}`, payload);
    return res.data?.data || res.data;
  },

  deactivate: async (id, { reason = "", leftCompany = false } = {}) => {
    const res = await api.post(`/employees/${id}/deactivate`, { reason, leftCompany });
    return res.data?.data || res.data;
  },

  /** Sets a new password on the employee's login. */
  resetPassword: async (id, password) => {
    const res = await api.post(`/employees/${id}/password`, { password });
    return res.data;
  },

  /**
   * Gives an existing employee a login. The username is the employee ID and the
   * role and branch come from the employee, so only a password is needed.
   */
  createLogin: async ({ employeeId, password }) => {
    const res = await api.post("/users", { employeeId, password });
    return res.data?.data || res.data;
  },

  // ─── Lookups for the form and filters ─────────────────────────────────────
  // Each one returns [] on failure so a missing permission never breaks the screen.
  getBranches: async () => {
    try {
      const res = await api.get("/branches");
      return pickArray(res.data, "branches", "items");
    } catch {
      return [];
    }
  },

  /**
   * Roles an employee can be given: the "Employee Roles" list in Master Defaults.
   * Each has requiresLogin (false for operators). Admin-level roles are only returned to admins.
   * Shaped like the other lookups ({ _id, name }) so dropdowns can treat them alike.
   */
  getRoleOptions: async () => {
    try {
      const res = await api.get("/employees/roles");
      return pickArray(res.data, "roles", "items").map((r) => ({
        _id: r.roleId,
        id: r.roleId,
        code: r.code,
        name: r.name,
        requiresLogin: r.requiresLogin !== false,
        // The pages the role gives by default (null = the role has no page list yet and can open everything)
        pageAccess: Array.isArray(r.pageAccess) ? r.pageAccess : null,
        // What the role may do on each page (null = every action on every page it has)
        pageActions: r.pageActions && typeof r.pageActions === "object" ? r.pageActions : null,
      }));
    } catch {
      return [];
    }
  },

  /** Menu items that can be ticked for an employee, as [{ group, items: [{ key, label }] }]. */
  getEmployeePageCatalog: async () => {
    try {
      const res = await api.get("/employees/page-catalog");
      return pickArray(res.data);
    } catch {
      return [];
    }
  },

  // ─── Role Management ──────────────────────────────────────────────────────
  /** Menu items that can be ticked, as [{ group, items: [{ key, label }] }]. */
  getPageCatalog: async () => {
    const res = await api.get("/roles/page-catalog");
    return pickArray(res.data);
  },

  /** Every role with the pages it is allowed (pageAccess is undefined for older, unrestricted roles). */
  listRoles: async () => {
    const res = await api.get("/roles");
    return pickArray(res.data, "roles");
  },

  createRole: async ({ name, description, pageAccess, pageActions, loginAllowed }) => {
    const code = String(name || "")
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "");
    const res = await api.post("/roles", { code, name, description, pageAccess, pageActions, loginAllowed });
    return res.data?.data || res.data;
  },

  updateRole: async (id, { name, description, pageAccess, pageActions, loginAllowed }) => {
    const res = await api.put(`/roles/${id}`, { name, description, pageAccess, pageActions, loginAllowed });
    return res.data?.data || res.data;
  },

  /** The saved history of permission changes, newest first: { items, total, page, limit }. */
  getPermissionAudit: async (params = {}) => {
    const res = await api.get("/roles/audit", { params });
    const body = res.data?.data || res.data || {};
    return { items: body.items || [], total: body.total || 0, page: body.page || 1, limit: body.limit || 25 };
  },

  deleteRole: async (id) => {
    const res = await api.delete(`/roles/${id}`);
    return res.data;
  },

  /** Branch a non-admin user is limited to, or "" when any branch may be chosen. */
  getLockedBranchId: () => {
    try {
      const u = JSON.parse(localStorage.getItem("user") || "{}");
      const role = String(u.role || localStorage.getItem("userRole") || "");
      if (role.toLowerCase() === "admin" || role.toUpperCase() === "SUPER_ADMIN") return "";
      return u.branchId?._id || u.branchId || "";
    } catch {
      return "";
    }
  },
};

export default employeesApi;
