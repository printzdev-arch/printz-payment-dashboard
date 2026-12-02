import api from "../../../shared/services/api";

const jobcardApi = {
  previewOrderNo: async (branchId) => {
    const res = await api.get("/jobcards/next-order-no", {
      params: branchId ? { branchId } : {},
    });
    return res.data?.data || res.data;
  },

  listMasters: async (params = {}) => {
    const res = await api.get("/jobcards/masters", { params });
    return res.data?.data || [];
  },

  createMaster: async (payload) => {
    const res = await api.post("/jobcards/masters", payload);
    return res.data?.data;
  },

  updateMaster: async (id, payload) => {
    const res = await api.put(`/jobcards/masters/${id}`, payload);
    return res.data?.data;
  },

  deleteMaster: async (id) => {
    const res = await api.delete(`/jobcards/masters/${id}`);
    return res.data;
  },

  bulkImportMasters: async ({ category, rows, replaceExisting = false }) => {
    const res = await api.post("/jobcards/masters/import", {
      category,
      rows,
      replaceExisting,
    });
    return res.data;
  },

  createJobCard: async (payload) => {
    const res = await api.post("/jobcards", payload);
    return res.data?.data;
  },

  listJobCards: async (params = {}) => {
    const res = await api.get("/jobcards", { params });
    return res.data?.data || { items: [], total: 0 };
  },

  getJobCardById: async (id) => {
    const res = await api.get(`/jobcards/${id}`);
    return res.data?.data;
  },

  searchCustomers: async (search = "") => {
    const res = await api.get("/customers", {
      params: { search, limit: 25 },
    });
    const d = res.data?.data;
    return Array.isArray(d) ? d : d?.items || d?.customers || [];
  },

  createCustomer: async (payload) => {
    const res = await api.post("/customers", payload);
    return res.data?.data;
  },

  getFinishingServices: async () => {
    try {
      const res = await api.get("/master-settings", {
        params: { category: "finishingServicesList" },
      });
      const list = res.data?.data || res.data || [];
      return Array.isArray(list)
        ? list.filter((x) => x.isActive !== false).map((x) => x.name || x.label || x.value).filter(Boolean)
        : [];
    } catch {
      return [];
    }
  },
};

export default jobcardApi;
