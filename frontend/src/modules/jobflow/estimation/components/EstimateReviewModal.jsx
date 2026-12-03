import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { X, CheckCircle, AlertCircle, Printer, Pencil } from "lucide-react";
import { toast } from "react-toastify";
import { printQuotation } from "../utils/printQuotation";

export const EstimateReviewModal = ({ isOpen, onClose, estimate, onApprove, viewOnly = false }) => {
  const navigate = useNavigate();
  const [managerRemarks, setManagerRemarks] = useState("");
  const [loading, setLoading] = useState(false);
  const currentEstimate = estimate || {};
  const jobNo = currentEstimate.jobNo || currentEstimate.orderNumber || "N/A";
  const customerName = currentEstimate.customerName || currentEstimate.customerId?.name || currentEstimate.customerSnapshot?.name || "Customer";
  const phone = currentEstimate.phone || currentEstimate.customerPhone || currentEstimate.customerSnapshot?.mobile || "-";
  const branch = currentEstimate.branchName || currentEstimate.branchId?.name || "Main Branch";
  const jobType = currentEstimate.jobType || "Print";
  const rawJob = currentEstimate.raw || currentEstimate;

  const isApproved = Boolean(
    currentEstimate.isApproved ||
    currentEstimate.status === "Approved" ||
    rawJob.estimationStatus === "APPROVED" ||
    ["DESIGN_QUEUE", "DESIGN_ASSIGNED", "DESIGN_IN_PROGRESS", "SAMPLE_APPROVAL", "PRODUCTION_PLANNING", "PRODUCTION", "QC", "DELIVERY", "COMPLETED"].includes(String(rawJob.currentStage || "").toUpperCase())
  );

  // A job order can be edited only until its estimate is approved, and never from a view-only window
  const editableStage = ["ENQUIRY", "ESTIMATION", "ESTIMATE_APPROVAL"].includes(String(rawJob.currentStage || currentEstimate.currentStage || "").toUpperCase());
  const canEditJob = !viewOnly && !isApproved && editableStage && rawJob.canEdit !== false;
  const editJobId = rawJob._id || rawJob.id || currentEstimate._id || currentEstimate.id;

  const specs = rawJob.specs || rawJob.specifications || currentEstimate.specs || rawJob.items?.[0]?.specifications || {};
  const defaultQty = Number(currentEstimate.quantity || rawJob.quantity || specs.quantity || 500);

  // Extract finishing services from all possible job order properties
  const finishingServicesList = (() => {
    if (Array.isArray(currentEstimate.finishingServices) && currentEstimate.finishingServices.length > 0) {
      return currentEstimate.finishingServices;
    }
    if (Array.isArray(rawJob.finishingServices) && rawJob.finishingServices.length > 0) {
      return rawJob.finishingServices;
    }
    const itemFinishing = rawJob.items?.[0]?.finishing || currentEstimate.items?.[0]?.finishing;
    if (Array.isArray(itemFinishing) && itemFinishing.length > 0) {
      return itemFinishing.map((f, i) => ({
        id: f.id || i + 1,
        name: f.name || f.option || f.code || "Finishing",
        config: f.notes || f.config || f.option || "Standard",
        unitPrice: Number(f.unitPrice || 0),
        quantity: Number(f.quantity || defaultQty),
        total: Number(f.total || (Number(f.quantity || defaultQty) * Number(f.unitPrice || 0))),
        unit: f.unit || "sheets",
      }));
    }
    return [];
  })();

  const finishingTotal = finishingServicesList.reduce(
    (sum, s) => sum + (Number(s.total) || (Number(s.quantity || 0) * Number(s.unitPrice || 0))),
    0
  );

  const rawItems = (Array.isArray(currentEstimate.items) && currentEstimate.items.length > 0)
    ? currentEstimate.items
    : (Array.isArray(rawJob.items) && rawJob.items.length > 0)
    ? rawJob.items
    : [];

  const defaultAmount = Number(currentEstimate.subtotal || rawJob.subtotal || currentEstimate.totalAmount || rawJob.totalAmount || rawJob.estimatedCost || 0);

  // Exact base product rate (prioritize specs.unitPrice, then item rate/unitPrice, then specs.productCost / defaultQty)
  const productUnitRate = Number(
    specs.unitPrice ||
    currentEstimate.items?.[0]?.rate ||
    currentEstimate.items?.[0]?.unitRate ||
    rawJob.items?.[0]?.unitRate ||
    rawJob.items?.[0]?.unitPrice ||
    (specs.productCost && defaultQty > 0 ? Number(specs.productCost) / defaultQty : 0) ||
    (defaultAmount > finishingTotal && defaultQty > 0 ? (defaultAmount - finishingTotal) / defaultQty : 0) ||
    (defaultQty > 0 ? Math.round((defaultAmount / defaultQty) * 100) / 100 : 0)
  );

  const productBaseCost = Number(
    specs.productCost ||
    (productUnitRate > 0 ? Math.round(defaultQty * productUnitRate * 100) / 100 : 0) ||
    (defaultAmount > finishingTotal ? defaultAmount - finishingTotal : defaultAmount)
  );

  // Prepare full breakdown showing base print job + all finishing services
  const baseItems = rawItems.length > 0
    ? rawItems.map((it) => {
        const isFinishing = it.itemName?.toLowerCase().includes("finishing") || it.name?.toLowerCase().includes("finishing") || it.itemType === "FINISHING";
        const q = Number(it.qty || it.quantity || defaultQty || 1);
        const r = isFinishing
          ? Number(it.rate || it.unitRate || it.unitPrice || 0)
          : Number(it.rate || it.unitRate || it.unitPrice || productUnitRate);
        const a = isFinishing
          ? Number(it.amount || it.totalPrice || (q * r))
          : (Number(it.amount) > 0 && Number(it.amount) !== Number(rawJob.grandTotal)
              ? Number(it.amount)
              : Math.round(q * r * 100) / 100 || productBaseCost);
        return {
          name: it.itemName || it.name || it.item || rawJob.title || rawJob.jobTitle || "Print Job Order",
          spec: it.description || it.spec || it.specification || specs.paperType || "Standard Print Specifications",
          qty: q,
          unit: it.unit || "PCS",
          rate: r,
          designCharge: Number(it.designCharge || 0),
          otherCharge: Number(it.otherCharge || 0),
          amount: a,
        };
      })
    : [
        {
          name: rawJob.title || rawJob.jobTitle || currentEstimate.title || "Print Job Order",
          spec: `${specs.paperType || "Standard Paper"} ${specs.paperGsm || ""} (${specs.size || "Standard"})`.trim(),
          qty: defaultQty,
          unit: "PCS",
          rate: productUnitRate,
          amount: productBaseCost,
        },
      ];

  const hasFinishingInBase = baseItems.some(
    (it) => it.name?.toLowerCase().includes("finishing") || it.spec?.toLowerCase().includes("finishing")
  );

  const finishingItems = finishingServicesList.map((svc) => ({
    name: `Finishing: ${svc.name}`,
    spec: `${svc.config || "Standard"} (${svc.quantity || defaultQty} ${svc.unit || "sheets"})`,
    qty: Number(svc.quantity || defaultQty),
    unit: (svc.unit || "PCS").toUpperCase(),
    rate: Number(svc.unitPrice || 0),
    amount: Number(svc.total || (Number(svc.quantity || defaultQty) * Number(svc.unitPrice || 0))),
  }));

  const items = baseItems;

  const itemsSubtotal = items.reduce((acc, it) => acc + (Number(it.amount) || 0), 0);
  const totalDesignCharge = items.reduce((acc, it) => acc + (Number(it.designCharge) || 0), 0);
  const totalOtherCharge = items.reduce((acc, it) => acc + (Number(it.otherCharge) || 0), 0);
  const itemsTaxTotal = rawItems.reduce((acc, it) => acc + (Number(it.taxAmount) || 0), 0);
  const subtotal = Number(rawJob.subtotal || currentEstimate.subtotal || 0) > 0
    ? Number(rawJob.subtotal || currentEstimate.subtotal)
    : itemsSubtotal;
  const taxRate = 0;
  const finalTax = Number(rawJob.taxAmount || currentEstimate.tax || itemsTaxTotal || 0);
  const extraCharges = Number(rawJob.urgentCharge || 0) + Number(rawJob.deliveryCharge || 0);
  const serverGrandTotal = Math.max(
    Number(rawJob.grandTotal || 0),
    Number(rawJob.totalAmount || 0),
    Number(rawJob.estimatedPrice || 0),
    Number(currentEstimate.amount || 0),
    Number(currentEstimate.total || 0)
  );
  const grandTotal = serverGrandTotal > 0 ? serverGrandTotal : (subtotal + finalTax + extraCharges);

  // Sync remarks when estimate opens
  React.useEffect(() => {
    if (estimate) {
      setManagerRemarks("");
    }
  }, [estimate, isOpen]);

  const total = grandTotal;

  const handlePrint = () => {
    printQuotation({
      ...currentEstimate,
      items,
      subtotal,
      grandTotal,
      finishingServices: finishingServicesList,
      specs,
      quantity: defaultQty,
    });
  };

  const handleApprove = async () => {
    setLoading(true);
    try {
      localStorage.removeItem("printz_active_job_id");

      await onApprove(estimate._id || estimate.id, {
        remarks: managerRemarks,
        items: items.map((it) => ({
          itemName: it.name,
          description: it.spec || "",
          quantity: it.qty,
          unit: it.unit,
          unitRate: it.rate,
          unitPrice: it.rate,
          amount: it.amount,
        })),
        subtotal,
        discountAmount: Number(currentEstimate.discountAmount || rawJob.discountAmount || 0),
        discountPercent: Number(currentEstimate.discountPercent || rawJob.discountPercent || 0),
        taxRate,
        taxAmount: finalTax,
        grandTotal,
      });
      toast.success("Estimate approved! Redirecting to create Invoice & record advance payment...");
      onClose();
      navigate(`/jobflow/invoice?jobId=${estimate._id || estimate.id || ""}`);
    } catch (err) {
      if (
        err.response?.status === 409 ||
        err.response?.data?.message?.includes("No pending estimate approval") ||
        err.message?.includes("No pending estimate approval")
      ) {
        localStorage.removeItem("printz_active_job_id");
        toast.info("Estimate already approved. Opening Invoicing...");
        onClose();
        navigate(`/jobflow/invoice?jobId=${estimate._id || estimate.id || ""}`);
      } else {
        toast.error(err.response?.data?.message || "Failed to approve estimate");
      }
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen || !estimate) return null;

  return (
    <div className="jf-modal-overlay">
      <div className="jf-modal jf-modal-lg">
        <div className="jf-modal-header">
          <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                <h2 className="jf-modal-title" style={{ margin: 0 }}>
                  Review Estimate: {jobNo}
                </h2>
                {isApproved ? (
                  <span className="jf-badge jf-badge-green">
                    <CheckCircle size={12} /> Approved
                  </span>
                ) : (
                  <span className="jf-badge jf-badge-amber">Pending Approval</span>
                )}
              </div>
              <p className="jf-header-subtitle" style={{ margin: "0.2rem 0 0 0" }}>
                Job Ref: {jobNo} • Customer: {customerName}
              </p>
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            
            <button type="button" className="jf-btn jf-btn-secondary jf-btn-sm" onClick={onClose} title="Close">
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="jf-modal-body" style={{ maxHeight: "75vh", overflowY: "auto" }}>
          {/* Job & Customer Information */}
          <div className="jf-card" style={{ marginBottom: "1.25rem", padding: "1rem" }}>
            <h3 className="jf-card-title" style={{ fontSize: "0.9rem", marginBottom: "0.5rem" }}>
              Job & Customer Information
            </h3>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "0.75rem", fontSize: "0.8125rem" }}>
              <div><span style={{ color: "#1e293b" }}>Job No:</span> <strong>{jobNo}</strong></div>
              <div><span style={{ color: "#1e293b" }}>Customer:</span> <strong>{customerName}</strong></div>
              <div><span style={{ color: "#1e293b" }}>Phone:</span> {phone}</div>
              <div><span style={{ color: "#1e293b" }}>Job Type:</span> <strong>{rawJob.items?.[0]?.jobType || jobType}</strong></div>
              <div><span style={{ color: "#1e293b" }}>Branch:</span> {branch}</div>
              <div>
                <span style={{ color: "#1e293b" }}>Priority:</span>{" "}
                <strong>{rawJob.priority === "URGENT" ? "Urgent" : "Normal"}</strong>
                {rawJob.priority === "URGENT" && Number(rawJob.urgentCharge || 0) > 0 && (
                  <span style={{ color: "#dc2626", fontWeight: 600 }}> (+₹{Number(rawJob.urgentCharge).toFixed(2)})</span>
                )}
              </div>
              <div>
                <span style={{ color: "#1e293b" }}>Delivery Type:</span> <strong>{rawJob.deliveryMethod || "Branch Counter Self-Pickup"}</strong>
                {Number(rawJob.deliveryCharge || 0) > 0 && (
                  <span style={{ color: "#059669", fontWeight: 600 }}> (+₹{Number(rawJob.deliveryCharge).toFixed(2)})</span>
                )}
              </div>
            </div>
          </div>

          <div className="jf-card" style={{ marginBottom: "1.25rem", padding: "1rem" }}>
            <h3 className="jf-card-title" style={{ fontSize: "0.9rem", marginBottom: "0.75rem" }}>
              Commercial Estimate Breakdown
            </h3>
            <table className="jf-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Item / Service</th>
                  <th>Specification</th>
                  <th>Qty</th>
                  <th>Unit</th>
                  <th>Rate (₹)</th>
                  <th>Design (₹)</th>
                  <th>Other (₹)</th>
                  <th>Amount (₹)</th>
                </tr>
              </thead>
              <tbody>
                {items.map((it, idx) => (
                  <tr key={idx}>
                    <td>{idx + 1}</td>
                    <td><strong>{it.name}</strong></td>
                    <td style={{ fontSize: "0.8125rem", color: "#1e293b" }}>{it.spec}</td>
                    <td>{it.qty}</td>
                    <td>{it.unit}</td>
                    <td>₹{Number(it.rate || 0).toFixed(2)}</td>
                    <td>₹{Number(it.designCharge || 0).toFixed(2)}</td>
                    <td>₹{Number(it.otherCharge || 0).toFixed(2)}</td>
                    <td><strong>₹{Number(it.amount || 0).toFixed(2)}</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Cost Summary Box */}
          <div style={{ display: "flex", justifyContent: "flex-end", marginTop: "1rem" }}>
            <div
              style={{
                width: "360px",
                background: "#f8fafc",
                padding: "1.125rem",
                borderRadius: "8px",
                border: "1px solid var(--jf-border)",
                boxShadow: "0 1px 3px rgba(0,0,0,0.04)",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.875rem", color: "#1e293b", marginBottom: "0.4rem" }}>
                <span>Subtotal:</span>
                <span style={{ fontWeight: 600 }}>₹{subtotal.toFixed(2)}</span>
              </div>
              {totalDesignCharge > 0 && (
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.875rem", color: "#1e293b", marginBottom: "0.4rem" }}>
                  <span>Design Charges (incl.):</span>
                  <span style={{ fontWeight: 600 }}>₹{totalDesignCharge.toFixed(2)}</span>
                </div>
              )}
              {totalOtherCharge > 0 && (
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.875rem", color: "#1e293b", marginBottom: "0.4rem" }}>
                  <span>Other Charges (incl.):</span>
                  <span style={{ fontWeight: 600 }}>₹{totalOtherCharge.toFixed(2)}</span>
                </div>
              )}
              {finalTax > 0 && (
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.875rem", color: "#1e293b", marginBottom: "0.4rem" }}>
                  <span>GST / Taxes:</span>
                  <span style={{ fontWeight: 600 }}>₹{finalTax.toFixed(2)}</span>
                </div>
              )}
              {Number(rawJob.urgentCharge || 0) > 0 && (
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.875rem", color: "#dc2626", marginBottom: "0.4rem" }}>
                  <span>Urgent Charge:</span>
                  <span style={{ fontWeight: 600 }}>₹{Number(rawJob.urgentCharge).toFixed(2)}</span>
                </div>
              )}
              {Number(rawJob.deliveryCharge || 0) > 0 && (
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.875rem", color: "#1e293b", marginBottom: "0.4rem" }}>
                  <span>Delivery Charge:</span>
                  <span style={{ fontWeight: 600 }}>₹{Number(rawJob.deliveryCharge).toFixed(2)}</span>
                </div>
              )}
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "1.25rem", color: "var(--jf-primary)", fontWeight: 700, borderTop: "1px dashed var(--jf-border)", paddingTop: "0.5rem" }}>
                <span>Grand Total:</span>
                <span>₹{grandTotal.toFixed(2)}</span>
              </div>
            </div>
          </div>
        </div>

        <div className="jf-modal-footer">
          <button
            type="button"
            className="jf-btn jf-btn-secondary"
            onClick={handlePrint}
            style={{ marginRight: "auto" }}
          >
            <Printer size={16} /> Print Quotation
          </button>
          {isApproved ? (
            <button
              type="button"
              className="jf-btn jf-btn-secondary"
              onClick={onClose}
              style={{ minWidth: "100px" }}
            >
              Close
            </button>
          ) : (
            <>
              <button type="button" className="jf-btn jf-btn-secondary" onClick={onClose} disabled={loading}>
                Back
              </button>
              {canEditJob && (
                <button
                  type="button"
                  className="jf-btn jf-btn-secondary"
                  style={{ color: "#dc2626", borderColor: "#fecaca", background: "#fef2f2" }}
                  onClick={async () => {
                    if (!window.confirm(`Delete order ${jobNo}?`)) return;
                    setLoading(true);
                    try {
                      await jobFlowApi.cancelJobOrder(editJobId, { reason: "Deleted from estimate review" });
                      toast.success("Order deleted");
                      onApproved?.();
                      onClose();
                    } catch (err) {
                      toast.error(err?.response?.data?.message || "Failed to delete order");
                    } finally {
                      setLoading(false);
                    }
                  }}
                  disabled={loading}
                >
                  Delete Order
                </button>
              )}
              <button
                type="button"
                className="jf-btn jf-btn-primary"
                onClick={handleApprove}
                disabled={loading}
              >
                <CheckCircle size={16} /> Approve Estimate
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default EstimateReviewModal;
