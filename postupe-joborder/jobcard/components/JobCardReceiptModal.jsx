import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { X, Printer, CheckCircle2, FileText } from "lucide-react";
import logo from "../../../shared/assets/logo.png";
import { formatInr } from "../utils/jobcardMath";

const DashedRule = () => (
  <div style={{ borderTop: "1.5px dashed #334155", margin: "0.55rem 0" }} />
);

export const JobCardReceiptModal = ({ isOpen, onClose, jobCard }) => {
  const [template, setTemplate] = useState("thermal"); // "thermal" | "a4"

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onClose]);

  if (!isOpen || !jobCard) return null;

  const items = jobCard.items || [];
  const customer = jobCard.customerSnapshot || {};
  const dateFormatted = new Date(jobCard.orderDate || jobCard.createdAt || Date.now()).toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  });

  const pageRule =
    template === "a4"
      ? "@page { size: A4; margin: 10mm; }"
      : "@page { size: 80mm auto; margin: 0; }";

  return createPortal(
    <div className="jc-print-portal">
      <style>{`@media print { ${pageRule} }`}</style>
      <div className="jc-modal-overlay" onClick={onClose}>
        <div
          className="jc-modal-card"
          onClick={(e) => e.stopPropagation()}
          style={{ maxWidth: template === "a4" ? "860px" : "680px" }}
        >
          {/* Modal Top Header */}
          <div className="jc-modal-header jc-no-print" style={{ background: "linear-gradient(90deg, #ecfdf5 0%, #ffffff 55%)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "0.65rem" }}>
              <div style={{ background: "#dcfce7", color: "#059669", padding: "0.45rem", borderRadius: "9px", display: "flex" }}>
                <FileText size={18} />
              </div>
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
                  <strong style={{ fontSize: "0.98rem", color: "#0f172a" }}>
                    Job Card · {jobCard.orderNo}
                  </strong>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: "0.25rem", background: "#dcfce7", color: "#047857", fontSize: "0.7rem", fontWeight: 700, padding: "0.15rem 0.5rem", borderRadius: "999px" }}>
                    <CheckCircle2 size={12} /> {jobCard.paymentStatus}
                  </span>
                </div>
                <div style={{ fontSize: "0.75rem", color: "#64748b" }}>
                  {customer.name} · {dateFormatted}
                </div>
              </div>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
              <div style={{ display: "flex", background: "#f1f5f9", padding: "0.2rem", borderRadius: "8px", border: "1px solid #e2e8f0" }}>
                <button
                  type="button"
                  onClick={() => setTemplate("a4")}
                  style={{
                    border: "none",
                    background: template === "a4" ? "#064e3b" : "transparent",
                    color: template === "a4" ? "#fff" : "#1e293b",
                    padding: "0.32rem 0.7rem",
                    borderRadius: "6px",
                    fontSize: "0.76rem",
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  A4 Invoice
                </button>
                <button
                  type="button"
                  onClick={() => setTemplate("thermal")}
                  style={{
                    border: "none",
                    background: template === "thermal" ? "#064e3b" : "transparent",
                    color: template === "thermal" ? "#fff" : "#1e293b",
                    padding: "0.32rem 0.7rem",
                    borderRadius: "6px",
                    fontSize: "0.76rem",
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  80mm Slip
                </button>
              </div>

              <button
                type="button"
                onClick={() => window.print()}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.35rem",
                  background: "#064e3b",
                  color: "#fff",
                  border: "none",
                  padding: "0.42rem 0.8rem",
                  borderRadius: "7px",
                  fontSize: "0.78rem",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                <Printer size={14} /> Print Slip
              </button>
              <button
                type="button"
                onClick={onClose}
                style={{ border: "none", background: "transparent", color: "#475569", padding: "0.35rem", cursor: "pointer" }}
              >
                <X size={18} />
              </button>
            </div>
          </div>

          {/* Preview Backdrop */}
          <div style={{ background: "#f1f5f9", padding: template === "a4" ? "1.25rem" : "1.5rem 1rem", display: "flex", justifyContent: "center" }}>
            <div
              style={{
                width: "100%",
                maxWidth: template === "a4" ? "760px" : "340px",
                background: "#ffffff",
                padding: template === "a4" ? "1.75rem" : "1.15rem 1rem",
                boxShadow: "0 10px 28px rgba(15, 23, 42, 0.1)",
                border: "1px solid #e2e8f0",
                fontFamily: template === "thermal" ? "'Courier New', Courier, monospace" : "inherit",
                color: "#0f172a",
                fontSize: template === "thermal" ? "0.76rem" : "0.86rem",
              }}
            >
              <div style={{ textAlign: "center" }}>
                <img src={logo} alt="PrintZ" style={{ height: "34px", margin: "0 auto 0.25rem", display: "block" }} />
                <div style={{ fontSize: "0.72rem", color: "#334155" }}>Printing & Digital Solutions</div>
                <div style={{ fontWeight: 800, fontSize: "0.84rem", marginTop: "0.25rem", letterSpacing: "0.03em" }}>
                  JOB CARD SLIP · {jobCard.paymentStatus}
                </div>
              </div>

              <DashedRule />

              <div style={{ display: "flex", flexDirection: "column", gap: "0.22rem" }}>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span>Order No:</span>
                  <strong>{jobCard.orderNo}</strong>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span>Date:</span>
                  <span>{dateFormatted}</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span>Customer:</span>
                  <span>{customer.name}</span>
                </div>
                {customer.mobile && (
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span>Mobile:</span>
                    <span>{customer.mobile}</span>
                  </div>
                )}
                {customer.gstin && (
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span>GSTIN:</span>
                    <span>{customer.gstin}</span>
                  </div>
                )}
                {jobCard.deliverByDate && (
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span>Deliver By:</span>
                    <span>{new Date(jobCard.deliverByDate).toLocaleDateString("en-IN", { dateStyle: "medium" })}</span>
                  </div>
                )}
              </div>

              <DashedRule />

              <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 800, paddingBottom: "0.25rem" }}>
                <span>Item</span>
                <span>Amount</span>
              </div>

              <DashedRule />

              <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
                {items.map((it, idx) => (
                  <div key={idx}>
                    <div style={{ fontWeight: 700 }}>
                      [{it.itemType === "FLEX" ? "WFP" : it.itemType === "DIGITAL" ? "DIGITAL PRINTING" : it.itemType === "GENERAL" ? "GIFTING" : it.itemType}]{" "}
                      {it.particular || it.mediaType || it.description} ({it.taxPercent}% GST)
                    </div>
                    {it.itemType === "FLEX" && (
                      <div style={{ fontSize: "0.7rem", color: "#475569" }}>
                        {it.widthFeet}ft × {it.heightFeet}ft = {it.areaFeet} sq.ft
                      </div>
                    )}
                    {(it.size || it.side) && (
                      <div style={{ fontSize: "0.7rem", color: "#475569" }}>
                        {[it.size, it.side].filter(Boolean).join(" · ")}
                      </div>
                    )}
                    <div style={{ display: "flex", justifyContent: "space-between", marginTop: "0.15rem" }}>
                      <span>
                        {it.qty} {it.unit} × {formatInr(it.rate)}
                      </span>
                      <strong>{formatInr(it.total)}</strong>
                    </div>
                  </div>
                ))}
              </div>

              <DashedRule />

              <div style={{ display: "flex", flexDirection: "column", gap: "0.22rem" }}>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span>Sub total:</span>
                  <span>{formatInr(jobCard.subtotal)}</span>
                </div>
                {Number(jobCard.discountAmount) > 0 && (
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span>Discount:</span>
                    <span>- {formatInr(jobCard.discountAmount)}</span>
                  </div>
                )}
                {Number(jobCard.urgentCharge) > 0 && (
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span>Urgent charge:</span>
                    <span>+ {formatInr(jobCard.urgentCharge)}</span>
                  </div>
                )}
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span>Tax (GST):</span>
                  <span>{formatInr(jobCard.taxAmount)}</span>
                </div>
              </div>

              <DashedRule />

              <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 800, fontSize: "0.95rem" }}>
                <span>GRAND TOTAL:</span>
                <span>{formatInr(jobCard.grandTotal)}</span>
              </div>

              <DashedRule />

              <div style={{ display: "flex", flexDirection: "column", gap: "0.22rem" }}>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span>Payment mode:</span>
                  <span>{jobCard.paymentMode}</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span>Total paid:</span>
                  <span>{formatInr(jobCard.amountPaid)}</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span>Balance due:</span>
                  <span>{formatInr(jobCard.balanceDue)}</span>
                </div>
              </div>

              <DashedRule />

              <div style={{ textAlign: "center", fontSize: "0.7rem", color: "#334155", marginTop: "0.35rem" }}>
                <div>*** Thank you for choosing Printz! ***</div>
                <div>This is a computer generated slip.</div>
              </div>
            </div>
          </div>

          {/* Modal Bottom Footer */}
          <div className="jc-modal-footer jc-no-print" style={{ justifyContent: "flex-end", background: "#ffffff" }}>
            <button
              type="button"
              onClick={onClose}
              style={{
                padding: "0.48rem 1rem",
                borderRadius: "8px",
                border: "1px solid #cbd5e1",
                background: "#ffffff",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Close
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              style={{
                padding: "0.48rem 1.1rem",
                borderRadius: "8px",
                border: "none",
                background: "#064e3b",
                color: "#ffffff",
                fontWeight: 700,
                display: "inline-flex",
                alignItems: "center",
                gap: "0.35rem",
                cursor: "pointer",
              }}
            >
              <Printer size={15} /> Print {template === "a4" ? "A4 Slip" : "80mm Slip"}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default JobCardReceiptModal;
