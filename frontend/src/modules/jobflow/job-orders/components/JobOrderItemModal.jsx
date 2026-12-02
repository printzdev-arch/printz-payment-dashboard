import React, { useState, useMemo, useEffect } from "react";
import { createPortal } from "react-dom";
import { X, Check } from "lucide-react";
import SelectField from "../../../../shared/ui/selects/SelectField";
import { jobOrdersApi } from "../api/jobOrdersApi";
import { calculateLineItem, formatInr, parseTaxPercent } from "../utils/jobOrderMath";

const TAX_OPTIONS = ["GST-0", "GST-5", "GST-12", "GST-18", "GST-28"];
const UNIT_OPTIONS = ["Sq.Ft", "Nos", "Sheet", "Pcs", "Box", "Set", "Roll"];
const DIM_UNITS = ["inch", "feet", "cm", "mm", "meter"];
const SIDE_OPTIONS = ["SS", "F&B", "Single Side", "Both Side"];
const JOB_TYPES = ["Print Only", "Design Only", "Print & Design"];
const FINISHING_SERVICES = [
  "Packing",
  "Lamination",
  "Cutting",
  "Trimming",
  "Binding",
  "Folding",
  "Creasing",
  "Die Cutting",
  "Foiling",
  "UV Coating",
  "Mounting",
];

export const JobOrderItemModal = ({
  isOpen,
  onClose,
  onConfirm,
  itemType = "FLEX",
  masterItem = null,
  initialValue = null,
  allMasters = [],
}) => {
  const [form, setForm] = useState({});
  const [finishingOptions, setFinishingOptions] = useState(FINISHING_SERVICES);
  const [showFinishing, setShowFinishing] = useState(false);

  useEffect(() => {
    let mounted = true;
    jobOrdersApi.getFinishingServices().then((list) => {
      if (mounted && Array.isArray(list) && list.length > 0) {
        setFinishingOptions(list);
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    if (initialValue) {
      setForm({ ...initialValue });
      setShowFinishing(Array.isArray(initialValue.finishingServices) && initialValue.finishingServices.length > 0);
      return;
    }
    setShowFinishing(false);
    const type = String(itemType || "FLEX").toUpperCase();
    setForm({
      itemType: type,
      masterId: masterItem?._id || null,
      description: "",
      particular: masterItem?.name || (type === "OTHER" ? "" : ""),
      mediaType:
        type === "FLEX"
          ? masterItem?.mediaName || masterItem?.name || ""
          : masterItem?.mediaName || "",
      size: masterItem?.size || "",
      side: type === "DIGITAL" ? "SS" : "",
      hsnSac: masterItem?.hsnCode || "0",
      widthValue: type === "FLEX" ? 12 : 0,
      widthUnit: "inch",
      heightValue: type === "FLEX" ? 12 : 0,
      heightUnit: "inch",
      qty: masterItem?.quantity || 1,
      sheetQty: type === "DIGITAL" ? 1 : 0,
      rate: masterItem?.saleRate ?? 0,
      unit: masterItem?.unit || (type === "FLEX" ? "Sq.Ft" : "Nos"),
      designCharge: 0,
      otherCharge: 0,
      discount: 0,
      jobType: "Print Only",
      finishingServices: [],
      includingTax: Boolean(masterItem?.includingTax),
      taxLabel: TAX_OPTIONS.includes(masterItem?.taxLabel) ? masterItem.taxLabel : "GST-18",
      taxPercent: parseTaxPercent(TAX_OPTIONS.includes(masterItem?.taxLabel) ? masterItem.taxLabel : "GST-18", 18),
    });
  }, [isOpen, itemType, masterItem, initialValue]);

  const computed = useMemo(() => calculateLineItem(form), [form]);

  const relatedVariants = useMemo(() => {
    const type = String(form.itemType || itemType).toUpperCase();
    if (!["DIGITAL", "OFFSET"].includes(type) || !form.particular) return [];
    return allMasters.filter(
      (m) => m.category === type && m.name.toLowerCase() === form.particular.toLowerCase()
    );
  }, [allMasters, form.itemType, form.particular, itemType]);

  const mediaChoices = useMemo(
    () => [...new Set(relatedVariants.map((v) => v.mediaName).filter(Boolean))],
    [relatedVariants]
  );

  const sizeChoices = useMemo(
    () => [
      ...new Set(
        relatedVariants
          .filter((v) => !form.mediaType || v.mediaName === form.mediaType)
          .map((v) => v.size)
          .filter(Boolean)
      ),
    ],
    [relatedVariants, form.mediaType]
  );

  if (!isOpen) return null;

  const setField = (key, value) => {
    setForm((prev) => {
      const next = { ...prev, [key]: value };
      if (key === "taxLabel") {
        next.taxPercent = parseTaxPercent(value, 18);
      }
      return next;
    });
  };

  const handleVariantChange = (key, value) => {
    setForm((prev) => {
      const next = { ...prev, [key]: value };
      const match = relatedVariants.find(
        (v) =>
          (!next.mediaType || v.mediaName === next.mediaType) &&
          (!next.size || v.size === next.size)
      );
      if (match) {
        next.masterId = match._id;
        next.rate = match.saleRate;
        next.qty = match.quantity || next.qty;
        next.hsnSac = match.hsnCode || next.hsnSac;
      }
      return next;
    });
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    onConfirm(computed);
  };

  const type = String(form.itemType || itemType).toUpperCase();

  return createPortal(
    <div className="jc-modal-overlay" onClick={onClose}>
      <form className="jc-modal-card" onClick={(e) => e.stopPropagation()} onSubmit={handleSubmit}>
        <div className="jc-modal-header">
          <div>
            <h3 style={{ margin: 0, fontSize: "1.02rem", fontWeight: 800, color: "#0f172a" }}>
              {initialValue ? "Edit" : "Add"} {type === "FLEX" ? "WFP" : type === "DIGITAL" ? "Digital Printing" : type === "GENERAL" ? "Gifting" : type} Item
            </h3>
            <div style={{ fontSize: "0.78rem", color: "#64748b" }}>
              {form.particular || form.mediaType || "Enter job card item details"}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{ border: "none", background: "#f1f5f9", borderRadius: "8px", padding: "0.35rem", cursor: "pointer" }}
          >
            <X size={18} />
          </button>
        </div>

        <div className="jc-modal-body">
          <div className="jc-form-grid">
            <div className="jc-field" style={{ gridColumn: "span 2" }}>
              <label>Description</label>
              <input
                className="jc-input"
                value={form.description || ""}
                onChange={(e) => setField("description", e.target.value)}
                placeholder="Job notes / print description"
              />
            </div>

            <div className="jc-field">
              <label>HSN/SAC</label>
              <input
                className="jc-input"
                value={form.hsnSac || ""}
                onChange={(e) => setField("hsnSac", e.target.value)}
              />
            </div>

            {type === "FLEX" && (
              <>
                <div className="jc-field" style={{ gridColumn: "span 2" }}>
                  <label>Media Type</label>
                  <input
                    className="jc-input"
                    value={form.mediaType || ""}
                    onChange={(e) => setField("mediaType", e.target.value)}
                    required
                  />
                </div>
                <div className="jc-field">
                  <label>Qty</label>
                  <input
                    type="number"
                    min="1"
                    step="any"
                    className="jc-input"
                    value={form.qty ?? 1}
                    onChange={(e) => setField("qty", e.target.value)}
                    required
                  />
                </div>
                <div className="jc-field">
                  <label>Width (Value)</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    className="jc-input"
                    value={form.widthValue ?? 0}
                    onChange={(e) => setField("widthValue", e.target.value)}
                    required
                  />
                </div>
                <div className="jc-field">
                  <label>Width (Unit)</label>
                  <select
                    className="jc-input"
                    value={form.widthUnit || "inch"}
                    onChange={(e) => setField("widthUnit", e.target.value)}
                  >
                    {DIM_UNITS.map((u) => (
                      <option key={u} value={u}>{u}</option>
                    ))}
                  </select>
                </div>
                <div className="jc-field">
                  <label>Width (Feet)</label>
                  <input className="jc-input" value={computed.widthFeet} readOnly style={{ background: "#f1f5f9" }} />
                </div>
                <div className="jc-field">
                  <label>Height (Value)</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    className="jc-input"
                    value={form.heightValue ?? 0}
                    onChange={(e) => setField("heightValue", e.target.value)}
                    required
                  />
                </div>
                <div className="jc-field">
                  <label>Height (Unit)</label>
                  <select
                    className="jc-input"
                    value={form.heightUnit || "inch"}
                    onChange={(e) => setField("heightUnit", e.target.value)}
                  >
                    {DIM_UNITS.map((u) => (
                      <option key={u} value={u}>{u}</option>
                    ))}
                  </select>
                </div>
                <div className="jc-field">
                  <label>Height (Feet)</label>
                  <input className="jc-input" value={computed.heightFeet} readOnly style={{ background: "#f1f5f9" }} />
                </div>
                <div className="jc-field">
                  <label>Area (Sq.Ft)</label>
                  <input className="jc-input" value={computed.areaFeet} readOnly style={{ background: "#ecfdf5", fontWeight: 700 }} />
                </div>
                <div className="jc-field">
                  <label>Rate / Sq.Ft.</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    className="jc-input"
                    value={form.rate ?? 0}
                    onChange={(e) => setField("rate", e.target.value)}
                    required
                  />
                </div>
              </>
            )}

            {(type === "DIGITAL" || type === "OFFSET") && (
              <>
                <div className="jc-field">
                  <label>Particular</label>
                  <input
                    className="jc-input"
                    value={form.particular || ""}
                    onChange={(e) => setField("particular", e.target.value)}
                    required
                  />
                </div>
                <div className="jc-field">
                  <label>Media</label>
                  {mediaChoices.length > 0 ? (
                    <select
                      className="jc-input"
                      value={form.mediaType || ""}
                      onChange={(e) => handleVariantChange("mediaType", e.target.value)}
                    >
                      {mediaChoices.map((m) => (
                        <option key={m} value={m}>{m}</option>
                      ))}
                    </select>
                  ) : (
                    <input
                      className="jc-input"
                      value={form.mediaType || ""}
                      onChange={(e) => setField("mediaType", e.target.value)}
                    />
                  )}
                </div>
                <div className="jc-field">
                  <label>Size</label>
                  {sizeChoices.length > 0 ? (
                    <select
                      className="jc-input"
                      value={form.size || ""}
                      onChange={(e) => handleVariantChange("size", e.target.value)}
                    >
                      {sizeChoices.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  ) : (
                    <input
                      className="jc-input"
                      value={form.size || ""}
                      onChange={(e) => setField("size", e.target.value)}
                    />
                  )}
                </div>
                {type === "DIGITAL" && (
                  <>
                    <div className="jc-field">
                      <label>Side / Machine</label>
                      <select
                        className="jc-input"
                        value={form.side || "SS"}
                        onChange={(e) => setField("side", e.target.value)}
                      >
                        {SIDE_OPTIONS.map((s) => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                    </div>
                    <div className="jc-field">
                      <label>Sheet Qty</label>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        className="jc-input"
                        value={form.sheetQty ?? 0}
                        onChange={(e) => setField("sheetQty", e.target.value)}
                      />
                    </div>
                  </>
                )}
                <div className="jc-field">
                  <label>Qty</label>
                  <input
                    type="number"
                    min="1"
                    step="any"
                    className="jc-input"
                    value={form.qty ?? 1}
                    onChange={(e) => setField("qty", e.target.value)}
                    required
                  />
                </div>
                <div className="jc-field">
                  <label>{type === "OFFSET" ? "Base Amount (Slab)" : "Rate"}</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    className="jc-input"
                    value={form.rate ?? 0}
                    onChange={(e) => setField("rate", e.target.value)}
                    required
                  />
                </div>
              </>
            )}

            {(type === "GENERAL" || type === "OTHER") && (
              <>
                <div className="jc-field" style={{ gridColumn: "span 2" }}>
                  <label>{type === "GENERAL" ? "Item" : "Item / Particular"}</label>
                  <input
                    className="jc-input"
                    value={form.particular || ""}
                    onChange={(e) => setField("particular", e.target.value)}
                    required
                  />
                </div>
                {type === "OTHER" && (
                  <div className="jc-field">
                    <label>Size</label>
                    <input
                      className="jc-input"
                      value={form.size || ""}
                      onChange={(e) => setField("size", e.target.value)}
                    />
                  </div>
                )}
                <div className="jc-field">
                  <label>Qty</label>
                  <input
                    type="number"
                    min="1"
                    step="any"
                    className="jc-input"
                    value={form.qty ?? 1}
                    onChange={(e) => setField("qty", e.target.value)}
                    required
                  />
                </div>
                <div className="jc-field">
                  <label>Rate</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    className="jc-input"
                    value={form.rate ?? 0}
                    onChange={(e) => setField("rate", e.target.value)}
                    required
                  />
                </div>
              </>
            )}

            <div className="jc-field">
              <label>Unit</label>
              <select
                className="jc-input"
                value={form.unit || "Nos"}
                onChange={(e) => setField("unit", e.target.value)}
              >
                {UNIT_OPTIONS.map((u) => (
                  <option key={u} value={u}>{u}</option>
                ))}
              </select>
            </div>

            {["FLEX", "DIGITAL", "OFFSET"].includes(type) && (
              <>
                <div className="jc-field">
                  <label>Design Charges</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    className="jc-input"
                    value={form.designCharge ?? 0}
                    onChange={(e) => setField("designCharge", e.target.value)}
                  />
                </div>
                <div className="jc-field">
                  <label>Other Charges</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    className="jc-input"
                    value={form.otherCharge ?? 0}
                    onChange={(e) => setField("otherCharge", e.target.value)}
                  />
                </div>
              </>
            )}

            <div className="jc-field">
              <label>Discount</label>
              <input
                type="number"
                min="0"
                step="any"
                className="jc-input"
                value={form.discount ?? 0}
                onChange={(e) => setField("discount", e.target.value)}
              />
            </div>

            <div className="jc-field">
              <label>Tax</label>
              <SelectField
                dropUp
                value={form.taxLabel || "GST-18"}
                onChange={(e) => setField("taxLabel", e.target.value)}
                options={TAX_OPTIONS.map((t) => ({ value: t, label: t }))}
              />
              <label style={{ display: "inline-flex", alignItems: "center", gap: "0.45rem", cursor: "pointer", marginTop: "0.45rem", marginBottom: 0 }}>
                <input
                  type="checkbox"
                  checked={Boolean(form.includingTax)}
                  onChange={(e) => setField("includingTax", e.target.checked)}
                />
                <span>Including Tax</span>
              </label>
            </div>

            <div className="jc-field">
              <label>Job Type</label>
              <SelectField
                dropUp
                value={form.jobType || "Print Only"}
                onChange={(e) => {
                  const val = e.target.value;
                  setField("jobType", val);
                  if (val !== "Print & Design") {
                    setShowFinishing(false);
                    setField("finishingServices", []);
                  }
                }}
                options={JOB_TYPES.map((jt) => ({ value: jt, label: jt }))}
              />
              {form.jobType === "Print & Design" && (
                <label style={{ display: "inline-flex", alignItems: "center", gap: "0.45rem", cursor: "pointer", marginTop: "0.45rem", marginBottom: 0 }}>
                  <input
                    type="checkbox"
                    checked={showFinishing}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setShowFinishing(checked);
                      if (!checked) setField("finishingServices", []);
                    }}
                  />
                  <span>Finishing Services Needed</span>
                </label>
              )}
            </div>
          </div>

          {/* Finishing Services Checkboxes */}
          {form.jobType === "Print & Design" && showFinishing && (
            <div style={{ borderTop: "1px dashed #cbd5e1", paddingTop: "0.75rem" }}>
              <div style={{ fontSize: "0.74rem", fontWeight: 700, color: "#475569", marginBottom: "0.45rem" }}>
                Finishing Services
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(145px, 1fr))", gap: "0.5rem" }}>
                {finishingOptions.map((svc) => {
                  const selected = Array.isArray(form.finishingServices) && form.finishingServices.includes(svc);
                  return (
                    <label
                      key={svc}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "0.45rem",
                        padding: "0.42rem 0.7rem",
                        borderRadius: "8px",
                        border: selected ? "1px solid #059669" : "1px solid #cbd5e1",
                        background: selected ? "#ecfdf5" : "#ffffff",
                        color: selected ? "#047857" : "#334155",
                        fontSize: "0.78rem",
                        fontWeight: 600,
                        cursor: "pointer",
                        transition: "all 0.15s ease",
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={selected}
                        style={{ accentColor: "#059669", margin: 0, cursor: "pointer" }}
                        onChange={(e) => {
                          const prev = Array.isArray(form.finishingServices) ? form.finishingServices : [];
                          const next = e.target.checked ? [...prev, svc] : prev.filter((s) => s !== svc);
                          setField("finishingServices", next);
                        }}
                      />
                      <span>{svc}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="jc-modal-footer">
          <div style={{ display: "flex", gap: "1.1rem", flexWrap: "wrap", fontSize: "0.86rem" }}>
            <span>Amount: <strong>{formatInr(computed.amount)}</strong></span>
            <span>Tax: <strong>{formatInr(computed.taxAmount)}</strong></span>
            <span style={{ color: "#047857", fontSize: "0.96rem" }}>
              Total: <strong>{formatInr(computed.total)}</strong>
            </span>
          </div>

          <div style={{ display: "flex", gap: "0.5rem" }}>
            <button
              type="button"
              onClick={onClose}
              style={{
                padding: "0.5rem 1rem",
                borderRadius: "8px",
                border: "1px solid #cbd5e1",
                background: "#ffffff",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              style={{
                padding: "0.5rem 1.25rem",
                borderRadius: "8px",
                border: "none",
                background: "#059669",
                color: "#ffffff",
                fontWeight: 700,
                display: "inline-flex",
                alignItems: "center",
                gap: "0.35rem",
                cursor: "pointer",
              }}
            >
              <Check size={16} /> OK
            </button>
          </div>
        </div>
      </form>
    </div>,
    document.body
  );
};

export default JobOrderItemModal;
