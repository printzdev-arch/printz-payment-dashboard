import React, { useEffect } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import {
  X,
  Check,
  Calculator,
  Palette,
  Layers,
  ShieldCheck,
  Truck,
  Banknote,
  ArrowRight,
  Printer,
} from "lucide-react";
import { formatInr } from "../utils/jobcardMath";

const STAGE_ORDER = {
  JOB: 1,
  ESTIMATION: 2,
  ESTIMATE_APPROVAL: 2,
  DESIGN_QUEUE: 3,
  DESIGN_ASSIGNED: 3,
  DESIGN_IN_PROGRESS: 3,
  SAMPLE_APPROVAL: 3,
  REVISION: 3,
  PRODUCTION_PLANNING: 4,
  PRODUCTION: 4,
  QC: 5,
  PACKING: 6,
  DELIVERY: 6,
  COMPLETED: 7,
};

export const JobCardProcessModal = ({ isOpen, onClose, jobCard, onOpenSlip }) => {
  const navigate = useNavigate();

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onClose]);

  if (!isOpen || !jobCard) return null;

  const jobType = String(jobCard.jobType || "PRINT_ONLY").toUpperCase();
  const stage = String(jobCard.currentStage || "ESTIMATION").toUpperCase();
  const currentRank = STAGE_ORDER[stage] || 2;
  const items = jobCard.items || [];
  const primaryItem = items[0] || {};
  const productLabel =
    primaryItem.particular || primaryItem.mediaType || primaryItem.description || "Job Card Item";
  const totalQty = items.reduce((s, it) => s + Number(it.qty || 0), 0);
  const finishingList = items.flatMap((it) => it.finishingServices || []);
  const customer = jobCard.customerSnapshot || {};
  const dueStr = jobCard.deliverByDate
    ? new Date(jobCard.deliverByDate).toLocaleDateString("en-IN")
    : "-";

  const allStages = [
    {
      key: "JOB",
      rank: 1,
      shortLabel: "Job",
      title: "Job Details",
      icon: Check,
      route: null,
      summary: (
        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.75rem", fontSize: "0.8rem", color: "#334155" }}>
          <span><strong>Product:</strong> {productLabel}{items.length > 1 ? ` (+${items.length - 1} more)` : ""}</span>
          <span><strong>Customer:</strong> {customer.name}{customer.mobile ? ` · ${customer.mobile}` : ""}</span>
          <span><strong>Quantity:</strong> {totalQty}</span>
          <span><strong>Delivery:</strong> {jobCard.deliveryType === "DELIVERY" ? "Delivery" : "Branch Counter Self-Pickup"}</span>
          {finishingList.length > 0 && (
            <span><strong>Finishing:</strong> {finishingList.join(", ")}</span>
          )}
        </div>
      ),
    },
    {
      key: "ESTIMATION",
      rank: 2,
      shortLabel: "Estimate",
      title: "Estimation",
      icon: Calculator,
      route: "/estimates",
      summary: (
        <div style={{ display: "flex", flexWrap: "wrap", gap: "1rem", fontSize: "0.8rem", color: "#334155" }}>
          <span><strong>Quote:</strong> {formatInr(jobCard.estimate?.grandTotal ?? jobCard.grandTotal)}</span>
          <span><strong>Approval:</strong> {jobCard.estimate?.status || "Pending"}</span>
          <span><strong>Advance paid:</strong> {formatInr(jobCard.estimate?.advanceAmount ?? jobCard.amountPaid ?? 0)}</span>
        </div>
      ),
    },
    ...(jobType !== "PRINT_ONLY"
      ? [
          {
            key: "DESIGN",
            rank: 3,
            shortLabel: "Design",
            title: "Design",
            icon: Palette,
            route: "/design",
            summary: (
              <div style={{ fontSize: "0.8rem", color: "#475569" }}>
                <strong>Status:</strong> {currentRank > 3 ? "Approved" : currentRank === 3 ? stage : "In design queue"}
              </div>
            ),
          },
        ]
      : []),
    ...(jobType !== "DESIGN_ONLY"
      ? [
          {
            key: "PRODUCTION",
            rank: 4,
            shortLabel: "Production",
            title: "Production",
            icon: Layers,
            route: "/production",
            summary: (
              <div style={{ fontSize: "0.8rem", color: "#475569" }}>
                <strong>Status:</strong> {currentRank > 4 ? "Completed" : currentRank === 4 ? stage : "Not started"}
              </div>
            ),
          },
          {
            key: "QC",
            rank: 5,
            shortLabel: "QC",
            title: "Quality Control",
            icon: ShieldCheck,
            route: "/qc",
            summary: (
              <div style={{ fontSize: "0.8rem", color: "#475569" }}>
                <strong>Status:</strong> {currentRank > 5 ? "Passed" : currentRank === 5 ? "In QC" : "Not started"}
              </div>
            ),
          },
        ]
      : []),
    {
      key: "DELIVERY",
      rank: 6,
      shortLabel: jobCard.deliveryType === "DELIVERY" ? "Delivery" : "Pickup",
      title: jobCard.deliveryType === "DELIVERY" ? "Delivery" : "Self Pickup",
      icon: Truck,
      route: "/delivery",
      summary: (
        <div style={{ fontSize: "0.8rem", color: "#475569" }}>
          <strong>Status:</strong> {currentRank > 6 ? "Handed over" : currentRank === 6 ? stage : "Pending"}
        </div>
      ),
    },
    {
      key: "SETTLEMENT",
      rank: 7,
      shortLabel: "Settlement",
      title: "Settlement",
      icon: Banknote,
      route: "/settlement",
      summary: (
        <div style={{ display: "flex", flexWrap: "wrap", gap: "1rem", fontSize: "0.8rem", color: "#475569" }}>
          <span><strong>Payment:</strong> {jobCard.paymentStatus || "UNPAID"}</span>
          <span><strong>Balance Due:</strong> {formatInr(jobCard.balanceDue ?? jobCard.grandTotal)}</span>
        </div>
      ),
    },
  ];

  const getStageState = (rank) => {
    if (rank < currentRank || stage === "COMPLETED") return "DONE";
    if (rank === currentRank) return "IN_PROGRESS";
    return "PENDING";
  };

  return createPortal(
    <div className="jc-modal-overlay" onClick={onClose}>
      <div className="jc-modal-card" style={{ maxWidth: "780px" }} onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="jc-modal-header">
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "0.6rem", flexWrap: "wrap" }}>
              <strong style={{ fontSize: "1.1rem", color: "#0f172a" }}>{jobCard.orderNo}</strong>
              <span style={{ background: "#f1f5f9", color: "#334155", fontSize: "0.74rem", fontWeight: 700, padding: "0.2rem 0.6rem", borderRadius: "8px", border: "1px solid #e2e8f0" }}>
                {stage}
              </span>
            </div>
            <div style={{ fontSize: "0.8rem", color: "#64748b", marginTop: "0.2rem" }}>
              {customer.name} · {productLabel} · Due {dueStr}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{ border: "1px solid #e2e8f0", background: "#fff", borderRadius: "8px", padding: "0.35rem", cursor: "pointer" }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Dynamic Stepper Bar */}
        <div style={{ padding: "1rem 1.25rem 0.5rem", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.35rem", overflowX: "auto" }}>
          {allStages.map((st, idx) => {
            const state = getStageState(st.rank);
            const Icon = st.icon;
            const bg = state === "DONE" ? "#059669" : state === "IN_PROGRESS" ? "#d97706" : "#e2e8f0";
            const fg = state === "PENDING" ? "#64748b" : "#ffffff";
            return (
              <React.Fragment key={st.key}>
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "0.3rem", minWidth: "60px" }}>
                  <div style={{ width: "34px", height: "34px", borderRadius: "50%", background: bg, color: fg, display: "flex", alignItems: "center", justifyContent: "center" }}>
                    <Icon size={16} />
                  </div>
                  <span style={{ fontSize: "0.72rem", fontWeight: 700, color: state === "IN_PROGRESS" ? "#b45309" : state === "DONE" ? "#047857" : "#64748b" }}>
                    {st.shortLabel}
                  </span>
                </div>
                {idx < allStages.length - 1 && (
                  <div style={{ flex: 1, height: "2px", background: state === "DONE" ? "#059669" : "#e2e8f0", marginBottom: "1rem", minWidth: "14px" }} />
                )}
              </React.Fragment>
            );
          })}
        </div>

        {/* Stage Cards */}
        <div className="jc-modal-body" style={{ gap: "0.65rem" }}>
          {allStages.map((st, idx) => {
            const state = getStageState(st.rank);
            const badgeStyle =
              state === "DONE"
                ? { background: "#dcfce7", color: "#047857", text: "Done" }
                : state === "IN_PROGRESS"
                ? { background: "#fef3c7", color: "#b45309", text: "In progress" }
                : { background: "#f1f5f9", color: "#64748b", text: "Pending" };

            return (
              <div
                key={st.key}
                style={{
                  border: "1px solid #d1fae5",
                  borderRadius: "12px",
                  padding: "0.85rem 1rem",
                  background: "#f8fffb",
                  display: "flex",
                  flexDirection: "column",
                  gap: "0.45rem",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem" }}>
                  <strong style={{ fontSize: "0.9rem", color: "#0f172a" }}>
                    {idx + 1}. {st.title}
                  </strong>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                    <span style={{ fontSize: "0.72rem", fontWeight: 700, padding: "0.18rem 0.55rem", borderRadius: "999px", background: badgeStyle.background, color: badgeStyle.color }}>
                      {badgeStyle.text}
                    </span>
                    {st.route && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          navigate(st.route);
                        }}
                        style={{
                          border: "1px solid #cbd5e1",
                          background: "#ffffff",
                          color: "#0f172a",
                          borderRadius: "8px",
                          padding: "0.25rem 0.6rem",
                          fontSize: "0.76rem",
                          fontWeight: 700,
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "0.25rem",
                          cursor: "pointer",
                        }}
                      >
                        Open <ArrowRight size={13} />
                      </button>
                    )}
                  </div>
                </div>
                {st.summary}
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div className="jc-modal-footer">
          <span style={{ fontSize: "0.82rem", fontWeight: 700, color: "#334155" }}>
            Status: {stage} · Payment: {jobCard.paymentStatus || "UNPAID"}
          </span>
          {onOpenSlip && (
            <button
              type="button"
              onClick={() => onOpenSlip(jobCard)}
              style={{
                border: "1px solid #cbd5e1",
                background: "#ffffff",
                color: "#0f172a",
                borderRadius: "8px",
                padding: "0.4rem 0.85rem",
                fontSize: "0.8rem",
                fontWeight: 700,
                display: "inline-flex",
                alignItems: "center",
                gap: "0.35rem",
                cursor: "pointer",
              }}
            >
              <Printer size={14} /> View Slip
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};

export default JobCardProcessModal;
