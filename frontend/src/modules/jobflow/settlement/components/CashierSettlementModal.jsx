import React, { useState, useEffect } from "react";
import {
  X,
  CreditCard,
  DollarSign,
  Receipt,
  RotateCcw,
  Printer,
  CheckCircle,
  AlertTriangle,
  History,
  ShieldAlert,
  Wallet
} from "lucide-react";
import { toast } from "react-toastify";
import settlementApi from "../api/settlementApi";
import StatusBadge from "../../shared/components/StatusBadge";

export const CashierSettlementModal = ({ isOpen, onClose, invoiceId, onPaymentComplete }) => {
  const [loading, setLoading] = useState(false);
  const [settlementData, setSettlementData] = useState(null);

  // Payment form state
  const [amount, setAmount] = useState("");
  const [paymentMode, setPaymentMode] = useState("CASH"); // CASH | CARD | UPI | BANK
  const [paymentReference, setPaymentReference] = useState("");
  const [remarks, setRemarks] = useState("Counter payment settlement");
  const [selectedReceipt, setSelectedReceipt] = useState(null);

  useEffect(() => {
    if (invoiceId && isOpen) {
      loadSettlementStatus();
    }
  }, [invoiceId, isOpen]);

  const loadSettlementStatus = async () => {
    setLoading(true);
    try {
      const res = await settlementApi.getInvoiceSettlement(invoiceId);
      const data = res?.data || res;
      setSettlementData(data);

      // Pre-populate amount with exact balanceDue, clamp max
      const balance = Number(data.balanceDue || 0);
      setAmount(balance > 0 ? balance.toFixed(2) : "0.00");
      setPaymentReference(paymentMode === "CASH" ? `CASH-REG-${Date.now().toString().slice(-4)}` : `TXN-${Date.now().toString().slice(-6)}`);
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to load settlement details");
    } finally {
      setLoading(false);
    }
  };

  const handleModeChange = (mode) => {
    setPaymentMode(mode);
    if (mode === "CASH") {
      setPaymentReference(`CASH-REG-${Date.now().toString().slice(-4)}`);
    } else if (mode === "UPI") {
      setPaymentReference(`UPI-${Date.now().toString().slice(-6)}`);
    } else if (mode === "CARD") {
      setPaymentReference(`CARD-POS-${Date.now().toString().slice(-4)}`);
    } else {
      setPaymentReference(`UTR-${Date.now().toString().slice(-6)}`);
    }
  };

  const handleCollectPayment = async (e) => {
    e.preventDefault();
    const payAmount = Number(amount);
    const balanceDue = Number(settlementData?.balanceDue || 0);

    if (payAmount <= 0) {
      toast.error("Please enter a valid payment amount greater than ₹0");
      return;
    }

    if (payAmount > balanceDue + 0.01) {
      toast.error(`Overpayment not allowed! Maximum collectible balance is ₹${balanceDue.toFixed(2)}`);
      return;
    }

    setLoading(true);
    try {
      const idempotencyKey = `PAY-IDEMP-${invoiceId}-${Date.now()}`;
      const payload = {
        amount: payAmount,
        paymentMode,
        paymentReference,
        remarks,
        idempotencyKey,
      };

      const res = await settlementApi.collectPayment(invoiceId, payload);
      const paymentResult = res?.data || res;
      toast.success(`Payment of ₹${payAmount.toFixed(2)} recorded via ${paymentMode}!`);

      // Refresh settlement status
      await loadSettlementStatus();
      if (onPaymentComplete) onPaymentComplete(paymentResult);
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to collect payment");
    } finally {
      setLoading(false);
    }
  };

  // Void payment
  const handleVoidPayment = async (paymentId) => {
    const reason = window.prompt("Reason for voiding / reversing this payment:", "Entered wrong payment mode / amount");
    if (!reason) return;

    setLoading(true);
    try {
      await settlementApi.voidPayment(paymentId, { reason });
      toast.info("Payment voided and reversed back to balance due!");
      await loadSettlementStatus();
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to void payment");
    } finally {
      setLoading(false);
    }
  };

  // Print / view payment receipt
  const handleViewReceipt = async (payment) => {
    try {
      const res = await settlementApi.getPaymentReceipt(payment._id || payment.id);
      const data = res?.data || res || {};
      setSelectedReceipt({ ...payment, ...data });
    } catch {
      setSelectedReceipt(payment);
    }
  };

  const handlePrintReceipt = () => {
    if (!selectedReceipt) return;
    const receiptNo = selectedReceipt.paymentNo || selectedReceipt._id || "RECEIPT";
    const invNo = settlementData?.invoiceNumber || "INV-CURRENT";
    const custName = settlementData?.customerName || "Customer";
    const mode = selectedReceipt.paymentMode || selectedReceipt.mode || selectedReceipt.paymentMethod || "—";
    const ref = selectedReceipt.paymentReference || selectedReceipt.reference || selectedReceipt.referenceNumber || "—";
    const paid = Number(selectedReceipt.amount || 0).toFixed(2);
    const dt = selectedReceipt.paymentDate
      ? new Date(selectedReceipt.paymentDate).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })
      : new Date().toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
    const win = window.open("", "_blank", "width=820,height=720");
    if (!win) {
      window.print();
      return;
    }
    win.document.write(`
      <html>
        <head>
          <title>Payment Receipt - ${receiptNo}</title>
          <style>
            body { font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; margin: 32px; }
            .card { max-width: 720px; margin: 0 auto; border: 1px solid #cbd5e1; border-radius: 10px; padding: 28px; }
            .head { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0d6245; padding-bottom: 14px; margin-bottom: 18px; }
            .brand { font-size: 20px; font-weight: 800; color: #0d6245; }
            .sub { font-size: 12px; color: #475569; margin-top: 2px; }
            .badge { display: inline-block; padding: 4px 10px; border-radius: 999px; background: #dcfce7; color: #15803d; font-size: 11px; font-weight: 700; }
            .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 20px; font-size: 13px; background: #f8fafc; padding: 14px; border-radius: 8px; border: 1px solid #e2e8f0; }
            .label { font-size: 11px; text-transform: uppercase; color: #64748b; font-weight: 700; margin-bottom: 4px; }
            table { width: 100%; border-collapse: collapse; margin-bottom: 18px; font-size: 13px; }
            th { background: #0d6245; color: #fff; text-align: left; padding: 9px 10px; font-size: 12px; }
            td { padding: 10px; border-bottom: 1px solid #e2e8f0; }
            .right { text-align: right; }
            .totals { width: 290px; margin-left: auto; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px 14px; font-size: 13px; }
            .trow { display: flex; justify-content: space-between; margin-bottom: 6px; }
            .tgrand { border-top: 1px dashed #cbd5e1; padding-top: 8px; margin-top: 6px; font-weight: 800; font-size: 15px; color: #0d6245; }
            .foot { margin-top: 24px; text-align: center; font-size: 11px; color: #64748b; }
          </style>
        </head>
        <body>
          <div class="card">
            <div class="head">
              <div>
                <div class="brand">PRINTZ PAYMENT RECEIPT</div>
                <div class="sub">Official Cashier Receipt Voucher</div>
              </div>
              <div class="right">
                <div style="font-weight:700;font-size:14px;">${receiptNo}</div>
                <div class="sub">${dt}</div>
                <div style="margin-top:4px;"><span class="badge">${selectedReceipt.status || "COMPLETED"}</span></div>
              </div>
            </div>
            <div class="grid">
              <div>
                <div class="label">Received From</div>
                <div><strong>${custName}</strong></div>
              </div>
              <div>
                <div class="label">Invoice &amp; Payment Details</div>
                <div>Invoice No: <strong>${invNo}</strong></div>
                <div>Mode: <strong>${mode}</strong> · Ref: <strong>${ref}</strong></div>
              </div>
            </div>
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>Description</th>
                  <th>Mode</th>
                  <th>Reference</th>
                  <th class="right">Amount (₹)</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>1</td>
                  <td>Payment received against Invoice <strong>${invNo}</strong></td>
                  <td>${mode}</td>
                  <td>${ref}</td>
                  <td class="right"><strong>₹${paid}</strong></td>
                </tr>
              </tbody>
            </table>
            <div class="totals">
              <div class="trow"><span>Total Invoiced:</span><span>₹${invoiceTotal.toFixed(2)}</span></div>
              <div class="trow"><span>Total Collected:</span><span>₹${amountPaid.toFixed(2)}</span></div>
              <div class="trow"><span>Remaining Balance:</span><span>₹${balanceDue.toFixed(2)}</span></div>
              <div class="trow tgrand"><span>Receipt Amount:</span><span>₹${paid}</span></div>
            </div>
            <div class="foot">Thank you for your payment. This is a computer-generated receipt voucher.</div>
          </div>
          <script>window.onload = function() { window.print(); };</script>
        </body>
      </html>
    `);
    win.document.close();
  };

  if (!isOpen) return null;

  const invoiceTotal = Number(settlementData?.invoiceTotal || 0);
  const amountPaid = Number(settlementData?.amountPaid || 0);
  const balanceDue = Number(settlementData?.balanceDue || 0);
  const paymentStatus = settlementData?.paymentStatus || (balanceDue === 0 ? "PAID" : amountPaid > 0 ? "PARTIAL" : "UNPAID");
  const paymentsList = settlementData?.payments || [];

  return (
    <div className="jf-modal-overlay">
      <div className="jf-modal jf-modal-lg">
        <div className="jf-modal-header">
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <Wallet size={22} style={{ color: "#059669" }} />
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                <h2 className="jf-modal-title">Cashier Payment Collection & Ledger</h2>
                <StatusBadge status={paymentStatus} domain="settlement" />
              </div>
              <div style={{ fontSize: "0.8rem", color: "#1e293b" }}>
                Invoice No: <strong>{settlementData?.invoiceNumber || "INV-CURRENT"}</strong> • Customer: <strong>{settlementData?.customerName || "Customer"}</strong>
              </div>
            </div>
          </div>
          <button type="button" className="jf-btn jf-btn-secondary jf-btn-sm" onClick={onClose} disabled={loading}>
            <X size={18} />
          </button>
        </div>

        <div className="jf-modal-body" style={{ maxHeight: "75vh", overflowY: "auto" }}>
          {/* Summary Cards */}
          <div style={{
            display: "grid",
            gridTemplateColumns: "1fr 1fr 1fr",
            gap: "1rem",
            marginBottom: "1.25rem"
          }}>
            <div style={{ background: "#f8fafc", padding: "1rem", borderRadius: "10px", border: "1px solid #e2e8f0" }}>
              <div style={{ fontSize: "0.75rem", color: "#1e293b", textTransform: "uppercase", fontWeight: 600 }}>Total Invoiced</div>
              <div style={{ fontSize: "1.3rem", fontWeight: 700, color: "#0f172a" }}>₹{invoiceTotal.toFixed(2)}</div>
            </div>

            <div style={{ background: "#f0fdf4", padding: "1rem", borderRadius: "10px", border: "1px solid #bbf7d0" }}>
              <div style={{ fontSize: "0.75rem", color: "#166534", textTransform: "uppercase", fontWeight: 600 }}>Amount Collected</div>
              <div style={{ fontSize: "1.3rem", fontWeight: 700, color: "#15803d" }}>₹{amountPaid.toFixed(2)}</div>
            </div>

            <div style={{ background: balanceDue > 0 ? "#fef2f2" : "#f0fdf4", padding: "1rem", borderRadius: "10px", border: `1px solid ${balanceDue > 0 ? "#fecaca" : "#bbf7d0"}` }}>
              <div style={{ fontSize: "0.75rem", color: balanceDue > 0 ? "#991b1b" : "#166534", textTransform: "uppercase", fontWeight: 600 }}>Remaining Balance Due</div>
              <div style={{ fontSize: "1.3rem", fontWeight: 700, color: balanceDue > 0 ? "#dc2626" : "#15803d" }}>₹{balanceDue.toFixed(2)}</div>
            </div>
          </div>

          {/* Payment Collection Form (if balance due > 0) */}
          {balanceDue > 0 ? (
            <form onSubmit={handleCollectPayment} style={{ background: "#ffffff", border: "1px solid #cbd5e1", borderRadius: "10px", padding: "1.25rem", marginBottom: "1.5rem" }}>
              <div style={{ fontWeight: 700, fontSize: "0.95rem", color: "#1e293b", marginBottom: "1rem", display: "flex", alignItems: "center", gap: "0.4rem" }}>
                <CreditCard size={18} style={{ color: "#2563eb" }} /> Collect Payment (Full or Split / Installment)
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1.2fr 1fr", gap: "1rem", marginBottom: "1rem" }}>
                <div className="jf-form-group">
                  <label className="jf-label jf-label-required">
                    Payment Amount (₹) <span style={{ color: "#1e293b", fontWeight: 400 }}>(Max: ₹{balanceDue.toFixed(2)})</span>
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    max={balanceDue}
                    className="jf-input"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    required
                    style={{ fontSize: "1.1rem", fontWeight: 700, color: "#0f172a" }}
                  />
                  <div style={{ display: "flex", gap: "0.5rem", marginTop: "0.35rem" }}>
                    <button
                      type="button"
                      className="jf-btn jf-btn-secondary jf-btn-sm"
                      onClick={() => setAmount(balanceDue.toFixed(2))}
                      style={{ fontSize: "0.75rem", padding: "0.2rem 0.5rem" }}
                    >
                      Full Balance (₹{balanceDue.toFixed(2)})
                    </button>
                    {balanceDue > 1000 && (
                      <button
                        type="button"
                        className="jf-btn jf-btn-secondary jf-btn-sm"
                        onClick={() => setAmount((balanceDue / 2).toFixed(2))}
                        style={{ fontSize: "0.75rem", padding: "0.2rem 0.5rem" }}
                      >
                        50% Split
                      </button>
                    )}
                  </div>
                </div>

                <div className="jf-form-group">
                  <label className="jf-label jf-label-required">Payment Mode</label>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.4rem" }}>
                    {["CASH", "UPI", "CARD", "BANK"].map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        className={`jf-btn ${paymentMode === mode ? "jf-btn-primary" : "jf-btn-secondary"} jf-btn-sm`}
                        onClick={() => handleModeChange(mode)}
                        style={{ justifyContent: "center" }}
                      >
                        {mode}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem", marginBottom: "1rem" }}>
                <div className="jf-form-group">
                  <label className="jf-label">Transaction Reference / UTR</label>
                  <input
                    type="text"
                    className="jf-input"
                    value={paymentReference}
                    onChange={(e) => setPaymentReference(e.target.value)}
                    placeholder="e.g. UPI-TXN-984210 or CASH-REG-01"
                  />
                </div>

                <div className="jf-form-group">
                  <label className="jf-label">Remarks</label>
                  <input
                    type="text"
                    className="jf-input"
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    placeholder="e.g. Final balance settlement at counter"
                  />
                </div>
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end" }}>
                <button
                  type="submit"
                  className="jf-btn jf-btn-primary"
                  disabled={loading || Number(amount) <= 0 || Number(amount) > balanceDue}
                  style={{ background: "#059669", borderColor: "#059669" }}
                >
                  {loading ? "Recording..." : `Confirm Payment (₹${Number(amount || 0).toFixed(2)})`}
                </button>
              </div>
            </form>
          ) : (
            <div style={{
              background: "#f0fdf4",
              border: "1px solid #86efac",
              borderRadius: "10px",
              padding: "1rem",
              marginBottom: "1.5rem",
              display: "flex",
              alignItems: "center",
              gap: "0.75rem",
              color: "#166534"
            }}>
              <CheckCircle size={22} />
              <div>
                <div style={{ fontWeight: 700 }}>Invoice Fully Settled!</div>
                <div style={{ fontSize: "0.85rem" }}>Zero balance due. This invoice is eligible for administrative job closure.</div>
              </div>
            </div>
          )}

          {/* Payment History / Ledger Table */}
          <div>
            <div style={{ fontWeight: 700, fontSize: "0.95rem", color: "#1e293b", marginBottom: "0.5rem", display: "flex", alignItems: "center", gap: "0.4rem" }}>
              <History size={18} style={{ color: "#1e293b" }} /> Payment Ledger & Receipt Vouchers
            </div>

            <table className="jf-table" style={{ fontSize: "0.85rem" }}>
              <thead>
                <tr>
                  <th>Payment No</th>
                  <th>Date & Time</th>
                  <th>Mode</th>
                  <th>Reference</th>
                  <th>Amount (₹)</th>
                  <th>Status</th>
                  <th style={{ textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {paymentsList.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: "center", padding: "1.5rem", color: "#1e293b" }}>
                      No payments recorded yet for this invoice.
                    </td>
                  </tr>
                ) : (
                  paymentsList.map((p, idx) => (
                    <tr key={p.id || p._id || idx}>
                      <td>
                        <strong>{p.paymentNo || `PAY-${idx + 1}`}</strong>
                      </td>
                      <td>
                        {p.paymentDate ? new Date(p.paymentDate).toLocaleString([], { dateStyle: "short", timeStyle: "short" }) : "Today"}
                      </td>
                      <td>
                        <span className="settlement-payment-pill">{p.paymentMode}</span>
                      </td>
                      <td style={{ fontFamily: "'Poppins', sans-serif", fontSize: "0.8rem" }}>
                        {p.paymentReference || "N/A"}
                      </td>
                      <td style={{ fontWeight: 700, color: p.status === "VOIDED" ? "#94a3b8" : "#059669" }}>
                        ₹{Number(p.amount || 0).toFixed(2)}
                      </td>
                      <td>
                        <span style={{
                          fontSize: "0.75rem",
                          fontWeight: 600,
                          padding: "0.15rem 0.5rem",
                          borderRadius: "9999px",
                          background: p.status === "VOIDED" ? "#fee2e2" : "#dcfce7",
                          color: p.status === "VOIDED" ? "#b91c1c" : "#15803d"
                        }}>
                          {p.status || "COMPLETED"}
                        </span>
                      </td>
                      <td style={{ textAlign: "right" }}>
                        <div style={{ display: "inline-flex", gap: "0.4rem" }}>
                          <button
                            type="button"
                            className="jf-btn jf-btn-secondary jf-btn-sm"
                            onClick={() => handleViewReceipt(p)}
                            title="Print Voucher Receipt"
                          >
                            <Printer size={13} />
                          </button>
                          {p.status !== "VOIDED" && (
                            <button
                              type="button"
                              className="jf-btn jf-btn-secondary jf-btn-sm"
                              onClick={() => handleVoidPayment(p._id || p.id)}
                              title="Void / Reverse Mistake"
                              style={{ color: "#dc2626" }}
                            >
                              <RotateCcw size={13} /> Void
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Receipt Modal Preview (Invoice-Style Voucher) */}
          {selectedReceipt && (() => {
            const receiptNo = selectedReceipt.paymentNo || selectedReceipt._id || "RECEIPT";
            const mode = selectedReceipt.paymentMode || selectedReceipt.mode || selectedReceipt.paymentMethod || "—";
            const ref = selectedReceipt.paymentReference || selectedReceipt.reference || selectedReceipt.referenceNumber || "—";
            const paidAmt = Number(selectedReceipt.amount || 0);
            const dt = selectedReceipt.paymentDate
              ? new Date(selectedReceipt.paymentDate).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })
              : "Today";
            return (
              <div style={{
                marginTop: "1.25rem",
                background: "#ffffff",
                border: "1px solid #cbd5e1",
                borderRadius: "10px",
                padding: "1.25rem",
                boxShadow: "0 2px 8px rgba(15, 23, 42, 0.06)",
                fontFamily: "'Poppins', sans-serif"
              }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", borderBottom: "2px solid #0d6245", paddingBottom: "0.75rem", marginBottom: "1rem" }}>
                  <div>
                    <div style={{ fontWeight: 800, fontSize: "1.05rem", color: "#0d6245" }}>PRINTZ PAYMENT RECEIPT</div>
                    <div style={{ fontSize: "0.75rem", color: "#64748b" }}>Official Cashier Receipt Voucher</div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
                    <div style={{ textAlign: "right" }}>
                      <div style={{ fontWeight: 700, fontSize: "0.875rem", color: "#0f172a" }}>{receiptNo}</div>
                      <div style={{ fontSize: "0.72rem", color: "#64748b" }}>{dt}</div>
                    </div>
                    <button type="button" onClick={() => setSelectedReceipt(null)} style={{ background: "#f1f5f9", border: "none", borderRadius: "6px", padding: "0.3rem", cursor: "pointer" }} aria-label="Close receipt">
                      <X size={16} />
                    </button>
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem", background: "#f8fafc", padding: "0.85rem 1rem", borderRadius: "8px", border: "1px solid #e2e8f0", marginBottom: "1rem", fontSize: "0.82rem" }}>
                  <div>
                    <div style={{ fontSize: "0.7rem", textTransform: "uppercase", color: "#64748b", fontWeight: 700, marginBottom: "0.2rem" }}>Received From</div>
                    <div style={{ fontWeight: 700, color: "#0f172a" }}>{settlementData?.customerName || "Customer"}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: "0.7rem", textTransform: "uppercase", color: "#64748b", fontWeight: 700, marginBottom: "0.2rem" }}>Invoice &amp; Payment Details</div>
                    <div>Invoice No: <strong>{settlementData?.invoiceNumber || "—"}</strong></div>
                    <div>Mode: <strong>{mode}</strong> · Ref: <strong>{ref}</strong></div>
                  </div>
                </div>

                <table className="jf-table" style={{ fontSize: "0.82rem", marginBottom: "1rem" }}>
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Description</th>
                      <th>Mode</th>
                      <th>Reference</th>
                      <th style={{ textAlign: "right" }}>Amount (₹)</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>1</td>
                      <td>Payment received against Invoice <strong>{settlementData?.invoiceNumber || "—"}</strong></td>
                      <td><span className="settlement-payment-pill">{mode}</span></td>
                      <td>{ref}</td>
                      <td style={{ textAlign: "right", fontWeight: 700, color: "#059669" }}>₹{paidAmt.toFixed(2)}</td>
                    </tr>
                  </tbody>
                </table>

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: "1rem", flexWrap: "wrap" }}>
                  <div style={{ fontSize: "0.75rem", color: "#64748b" }}>
                    Status: <strong style={{ color: "#15803d" }}>{selectedReceipt.status || "COMPLETED"}</strong>
                  </div>
                  <div style={{ minWidth: "260px", background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "8px", padding: "0.75rem 1rem", fontSize: "0.82rem" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "0.25rem" }}>
                      <span style={{ color: "#64748b" }}>Total Invoiced:</span>
                      <span>₹{invoiceTotal.toFixed(2)}</span>
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "0.25rem" }}>
                      <span style={{ color: "#64748b" }}>Total Collected:</span>
                      <span>₹{amountPaid.toFixed(2)}</span>
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "0.4rem" }}>
                      <span style={{ color: "#64748b" }}>Remaining Balance:</span>
                      <span>₹{balanceDue.toFixed(2)}</span>
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", borderTop: "1px dashed #cbd5e1", paddingTop: "0.45rem", fontWeight: 800, fontSize: "0.95rem", color: "#0d6245" }}>
                      <span>Receipt Amount:</span>
                      <span>₹{paidAmt.toFixed(2)}</span>
                    </div>
                  </div>
                </div>

                <div style={{ marginTop: "1rem", display: "flex", justifyContent: "flex-end" }}>
                  <button type="button" className="jf-btn jf-btn-primary jf-btn-sm" onClick={handlePrintReceipt}>
                    <Printer size={14} /> Print Receipt Voucher
                  </button>
                </div>
              </div>
            );
          })()}
        </div>

        <div className="jf-modal-footer">
          <button type="button" className="jf-btn jf-btn-secondary" onClick={onClose} disabled={loading}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

export default CashierSettlementModal;
