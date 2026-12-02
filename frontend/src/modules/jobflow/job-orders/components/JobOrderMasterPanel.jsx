import React, { useState, useMemo } from "react";
import { createPortal } from "react-dom";
import { Plus, Upload, Trash2, Edit2, Search, X } from "lucide-react";
import { toast } from "react-toastify";
import DataTable from "../../../../shared/ui/DataTable/DataTable";
import SelectField from "../../../../shared/ui/selects/SelectField";
import { jobOrdersApi } from "../api/jobOrdersApi";
import { formatInr, parseMasterCsvText } from "../utils/jobOrderMath";

const MASTER_CATEGORIES = [
  { key: "FLEX", label: "WFP Master" },
  { key: "DIGITAL", label: "Digital Printing Master" },
  { key: "OFFSET", label: "Offset Item Master" },
  { key: "GENERAL", label: "Gifting Master" },
];

export const JobOrderMasterPanel = ({ masters = [], onRefresh }) => {
  const [activeCat, setActiveCat] = useState("FLEX");
  const [search, setSearch] = useState("");
  const [showImport, setShowImport] = useState(false);
  const [csvText, setCsvText] = useState("");
  const [replaceExisting, setReplaceExisting] = useState(false);
  const [importing, setImporting] = useState(false);

  const [editingItem, setEditingItem] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({});

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return masters
      .filter((m) => m.category === activeCat)
      .filter(
        (m) =>
          !q ||
          (m.name || "").toLowerCase().includes(q) ||
          (m.mediaName || "").toLowerCase().includes(q) ||
          (m.itemCode || "").toLowerCase().includes(q) ||
          (m.size || "").toLowerCase().includes(q)
      );
  }, [masters, activeCat, search]);

  const parsedPreview = useMemo(() => parseMasterCsvText(csvText, activeCat), [csvText, activeCat]);

  const openAdd = () => {
    setEditingItem(null);
    setForm({
      category: activeCat,
      name: "",
      mediaName: "",
      subCategory: "",
      size: "",
      quantity: 1,
      itemCode: "",
      hsnCode: "0",
      saleRate: 0,
      costRate: 0,
      unit: activeCat === "FLEX" ? "Sq.Ft" : "Nos",
      taxLabel: "GST-18",
      includingTax: false,
      availableStock: 0,
    });
    setShowForm(true);
  };

  const openEdit = (item) => {
    setEditingItem(item);
    setForm({ ...item });
    setShowForm(true);
  };

  const handleSaveMaster = async (e) => {
    e.preventDefault();
    try {
      if (editingItem?._id) {
        await jobOrdersApi.updateMaster(editingItem._id, form);
        toast.success("Master item updated");
      } else {
        await jobOrdersApi.createMaster({ ...form, category: activeCat });
        toast.success("Master item added");
      }
      setShowForm(false);
      onRefresh();
    } catch (err) {
      toast.error(err?.response?.data?.message || "Failed to save master item");
    }
  };

  const handleDelete = async (id) => {
    try {
      await jobOrdersApi.deleteMaster(id);
      toast.success("Master item removed");
      onRefresh();
    } catch (err) {
      toast.error("Failed to delete master item");
    }
  };

  const handleFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => setCsvText(String(ev.target?.result || ""));
    reader.readAsText(file);
  };

  const handleImport = async () => {
    if (parsedPreview.length === 0) {
      toast.warning("No valid rows detected in CSV/Excel text.");
      return;
    }
    setImporting(true);
    try {
      const res = await jobOrdersApi.bulkImportMasters({
        category: activeCat,
        rows: parsedPreview,
        replaceExisting,
      });
      toast.success(res.message || `Imported ${parsedPreview.length} items`);
      setCsvText("");
      setShowImport(false);
      onRefresh();
    } catch (err) {
      toast.error(err?.response?.data?.message || "Import failed");
    } finally {
      setImporting(false);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
      <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "0.75rem", alignItems: "center" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", flexWrap: "wrap", flex: 1 }}>
          <div style={{ minWidth: "230px" }}>
            <SelectField
              value={activeCat}
              onChange={(e) => setActiveCat(e.target.value)}
              options={MASTER_CATEGORIES.map((c) => ({ value: c.key, label: c.label }))}
            />
          </div>
          <div className="jc-search-box" style={{ maxWidth: "320px", width: "100%", flex: "none" }}>
            <Search size={16} className="jc-search-icon" />
            <input
              className="jc-input jc-search-input"
              placeholder={`Search ${activeCat} master items...`}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={() => setShowImport((v) => !v)}
            style={{
              padding: "0.48rem 0.9rem",
              borderRadius: "8px",
              border: "none",
              background: "#064e3b",
              color: "#ffffff",
              fontWeight: 700,
              fontSize: "0.82rem",
              display: "inline-flex",
              alignItems: "center",
              gap: "0.35rem",
              cursor: "pointer",
            }}
          >
            <Upload size={15} /> Import CSV / Excel
          </button>
          <button
            type="button"
            onClick={openAdd}
            style={{
              padding: "0.48rem 0.9rem",
              borderRadius: "8px",
              border: "none",
              background: "#059669",
              color: "#ffffff",
              fontWeight: 700,
              fontSize: "0.82rem",
              display: "inline-flex",
              alignItems: "center",
              gap: "0.35rem",
              cursor: "pointer",
            }}
          >
            <Plus size={15} /> Add Item
          </button>
        </div>
      </div>

      {showImport &&
        createPortal(
          <div className="jc-modal-overlay" onClick={() => setShowImport(false)}>
            <div className="jc-modal-card" onClick={(e) => e.stopPropagation()}>
              <div className="jc-modal-header">
                <strong style={{ fontSize: "0.95rem" }}>Import {activeCat} Master from CSV / Excel Paste</strong>
                <button type="button" onClick={() => setShowImport(false)} style={{ border: "none", background: "#f1f5f9", borderRadius: "8px", padding: "0.35rem", cursor: "pointer" }}>
                  <X size={16} />
                </button>
              </div>
              <div className="jc-modal-body">
                <input type="file" accept=".csv,.txt,.tsv" onChange={handleFileUpload} />
                <textarea
                  rows={6}
                  className="jc-input"
                  placeholder="Or paste CSV / Excel rows here (including header row)..."
                  value={csvText}
                  onChange={(e) => setCsvText(e.target.value)}
                />
                <label style={{ display: "inline-flex", alignItems: "center", gap: "0.4rem", fontSize: "0.82rem" }}>
                  <input
                    type="checkbox"
                    checked={replaceExisting}
                    onChange={(e) => setReplaceExisting(e.target.checked)}
                  />
                  Replace existing {activeCat} master items
                </label>
              </div>
              <div className="jc-modal-footer">
                <span style={{ fontSize: "0.82rem", color: "#475569" }}>
                  Detected: <strong>{parsedPreview.length}</strong> rows
                </span>
                <div style={{ display: "flex", gap: "0.5rem" }}>
                  <button type="button" onClick={() => setShowImport(false)} style={{ padding: "0.45rem 0.9rem", borderRadius: "8px", border: "1px solid #cbd5e1", background: "#fff", cursor: "pointer" }}>
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={importing || parsedPreview.length === 0}
                    onClick={handleImport}
                    style={{
                      padding: "0.45rem 1rem",
                      borderRadius: "8px",
                      border: "none",
                      background: "#059669",
                      color: "#ffffff",
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    {importing ? "Importing..." : "Import Now"}
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {showForm &&
        createPortal(
          <div className="jc-modal-overlay" onClick={() => setShowForm(false)}>
            <form className="jc-modal-card" onClick={(e) => e.stopPropagation()} onSubmit={handleSaveMaster}>
              <div className="jc-modal-header">
                <strong style={{ fontSize: "0.95rem" }}>{editingItem ? "Edit" : "New"} {activeCat} Master Item</strong>
                <button type="button" onClick={() => setShowForm(false)} style={{ border: "none", background: "#f1f5f9", borderRadius: "8px", padding: "0.35rem", cursor: "pointer" }}>
                  <X size={16} />
                </button>
              </div>
              <div className="jc-modal-body">
                <div className="jc-form-grid">
                  <div className="jc-field">
                    <label>{activeCat === "FLEX" ? "Media Name *" : "Item Name *"}</label>
                    <input
                      className="jc-input"
                      required
                      value={form.name || ""}
                      onChange={(e) => setForm({ ...form, name: e.target.value, mediaName: activeCat === "FLEX" ? e.target.value : form.mediaName })}
                    />
                  </div>
                  {activeCat !== "FLEX" && (
                    <div className="jc-field">
                      <label>Media Name</label>
                      <input className="jc-input" value={form.mediaName || ""} onChange={(e) => setForm({ ...form, mediaName: e.target.value })} />
                    </div>
                  )}
                  <div className="jc-field">
                    <label>{activeCat === "FLEX" || activeCat === "GENERAL" ? "Category" : "Size"}</label>
                    <input
                      className="jc-input"
                      value={activeCat === "FLEX" || activeCat === "GENERAL" ? form.subCategory || "" : form.size || ""}
                      onChange={(e) =>
                        activeCat === "FLEX" || activeCat === "GENERAL"
                          ? setForm({ ...form, subCategory: e.target.value })
                          : setForm({ ...form, size: e.target.value })
                      }
                    />
                  </div>
                  <div className="jc-field">
                    <label>{activeCat === "FLEX" ? "Sale Rate / Sq.Ft" : "Sale Rate / Amount"}</label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      className="jc-input"
                      required
                      value={form.saleRate ?? 0}
                      onChange={(e) => setForm({ ...form, saleRate: Number(e.target.value) })}
                    />
                  </div>
                  <div className="jc-field">
                    <label>HSN/SAC</label>
                    <input className="jc-input" value={form.hsnCode || "0"} onChange={(e) => setForm({ ...form, hsnCode: e.target.value })} />
                  </div>
                  <div className="jc-field">
                    <label>Tax</label>
                    <select className="jc-input" value={form.taxLabel || "GST-18"} onChange={(e) => setForm({ ...form, taxLabel: e.target.value })}>
                      <option value="GST-0">GST-0</option>
                      <option value="GST-5">GST-5</option>
                      <option value="GST-12">GST-12</option>
                      <option value="GST-18">GST-18</option>
                      <option value="GST-28">GST-28</option>
                    </select>
                  </div>
                </div>
              </div>
              <div className="jc-modal-footer" style={{ justifyContent: "flex-end" }}>
                <button type="button" onClick={() => setShowForm(false)} style={{ padding: "0.45rem 0.9rem", borderRadius: "8px", border: "1px solid #cbd5e1", background: "#fff", cursor: "pointer" }}>
                  Cancel
                </button>
                <button type="submit" style={{ padding: "0.45rem 1rem", borderRadius: "8px", border: "none", background: "#059669", color: "#fff", fontWeight: 700, cursor: "pointer" }}>
                  Save
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}

      <DataTable
        mobileCards
        searchable={false}
        pageSize={15}
        emptyMessage={`No ${activeCat} master items found. Click "Add Item" or "Import CSV / Excel" to populate.`}
        data={filtered}
        columns={[
          {
            key: "name",
            label: "NAME",
            render: (m) => <span style={{ fontWeight: 600 }}>{m.name}</span>,
          },
          {
            key: "mediaName",
            label: "MEDIA / CATEGORY",
            render: (m) => m.mediaName || m.subCategory || "-",
          },
          {
            key: "size",
            label: "SIZE / CODE",
            render: (m) => m.size || m.itemCode || "-",
          },
          {
            key: "saleRate",
            label: "RATE",
            render: (m) => (
              <span style={{ fontWeight: 700, color: "#059669" }}>
                {formatInr(m.saleRate)}
              </span>
            ),
          },
          {
            key: "taxLabel",
            label: "TAX",
            render: (m) => m.taxLabel,
          },
          {
            key: "actions",
            label: "ACTIONS",
            align: "right",
            render: (m) => (
              <div style={{ display: "flex", gap: "0.4rem", justifyContent: "flex-end" }}>
                <button
                  type="button"
                  onClick={() => openEdit(m)}
                  style={{
                    border: "none",
                    background: "#eff6ff",
                    color: "#1d4ed8",
                    padding: "0.3rem 0.45rem",
                    borderRadius: "6px",
                    cursor: "pointer",
                  }}
                >
                  <Edit2 size={14} />
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(m._id)}
                  style={{
                    border: "none",
                    background: "#fef2f2",
                    color: "#dc2626",
                    padding: "0.3rem 0.45rem",
                    borderRadius: "6px",
                    cursor: "pointer",
                  }}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ),
          },
        ]}
      />
    </div>
  );
};

export default JobOrderMasterPanel;
