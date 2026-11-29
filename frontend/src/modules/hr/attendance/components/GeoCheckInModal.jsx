import React, { useCallback, useEffect, useRef, useState } from "react";
import { X, Smartphone, QrCode, ListChecks, Send, Copy, Printer, RefreshCw, MessageCircle } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import attendanceApi from "../api/attendanceApi";

/**
 * Manager / admin tools for geofenced attendance: send each employee today's WhatsApp check-in link, show or print the
 * branch QR code, and see who punched, who was turned away, and who stepped out of the shop.
 */

const errorText = (e, fallback) => e?.response?.data?.message || e?.message || fallback;

const ACTION_LABEL = { CHECK_IN: "Check in", CHECK_OUT: "Check out", GO_OUT: "Went out", COME_BACK: "Came back" };

const waLink = (mobile, text) => `https://wa.me/91${String(mobile).replace(/\D/g, "").slice(-10)}?text=${encodeURIComponent(text)}`;

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (_) {
    return false;
  }
}

export default function GeoCheckInModal({ isOpen, onClose, branchId, branchName }) {
  const [tab, setTab] = useState("links");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");

  const [linkResult, setLinkResult] = useState(null);
  const [qr, setQr] = useState(null);
  const [events, setEvents] = useState([]);
  const [onlyRejected, setOnlyRejected] = useState(false);
  const qrBox = useRef(null);

  const loadQr = useCallback(async () => {
    try {
      setError("");
      setQr(await attendanceApi.geoGetBranchQr(branchId));
    } catch (e) {
      setError(errorText(e, "Could not load the branch QR code."));
    }
  }, [branchId]);

  const loadEvents = useCallback(async () => {
    try {
      setError("");
      setEvents(await attendanceApi.geoListEvents(branchId, onlyRejected ? { result: "REJECTED" } : {}));
    } catch (e) {
      setError(errorText(e, "Could not load the location log."));
    }
  }, [branchId, onlyRejected]);

  useEffect(() => {
    if (!isOpen) return;
    setLinkResult(null);
    setNote("");
    setError("");
    setTab("links");
  }, [isOpen, branchId]);

  useEffect(() => {
    if (isOpen && tab === "qr") loadQr();
    if (isOpen && tab === "log") loadEvents();
  }, [isOpen, tab, loadQr, loadEvents]);

  // A rotating QR is replaced on the screen before it expires
  useEffect(() => {
    if (!isOpen || tab !== "qr" || !qr?.rotates) return undefined;
    const timer = setInterval(loadQr, Math.max(30, (qr.rotateMinutes * 60) / 2) * 1000);
    return () => clearInterval(timer);
  }, [isOpen, tab, qr?.rotates, qr?.rotateMinutes, loadQr]);

  if (!isOpen) return null;

  const sendAll = async () => {
    setBusy(true);
    setError("");
    setNote("");
    try {
      setLinkResult(await attendanceApi.geoSendLinks(branchId));
    } catch (e) {
      setError(errorText(e, "Could not create the links."));
    } finally {
      setBusy(false);
    }
  };

  const copy = async (url) => setNote((await copyText(url)) ? "Link copied." : "Could not copy. Select the link and copy it by hand.");

  const resetQr = async () => {
    if (!window.confirm("Replace the branch QR code? The printed one stops working immediately and you must print the new one.")) return;
    setBusy(true);
    try {
      setQr(await attendanceApi.geoResetBranchQr(branchId));
      setNote("New QR code created. The old one no longer works.");
    } catch (e) {
      setError(errorText(e, "Could not replace the QR code."));
    } finally {
      setBusy(false);
    }
  };

  const printQr = () => {
    const svg = qrBox.current?.innerHTML;
    if (!svg) return;
    const w = window.open("", "_blank", "width=640,height=800");
    if (!w) {
      setError("Allow pop-ups to print the poster.");
      return;
    }
    const safeName = String(qr?.branch?.name || branchName || "").replace(/[<>&]/g, "");
    w.document.write(
      `<html><head><title>Attendance QR</title><style>body{font-family:system-ui,sans-serif;text-align:center;padding:40px}h1{margin:0 0 4px}p{color:#475569;font-size:18px}svg{width:420px;height:420px;margin:24px 0}</style></head><body><h1>${safeName}</h1><p>Scan to mark your attendance</p>${svg}<p>Check in &bull; Going out &bull; I'm back &bull; Check out</p></body></html>`
    );
    w.document.close();
    w.focus();
    w.print();
  };

  const notReady = qr && qr.branch && qr.branch.configured === false;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" style={{ maxWidth: "760px", width: "100%" }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <div style={{ width: 32, height: 32, borderRadius: 8, backgroundColor: "#ecfdf5", color: "#059669", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <Smartphone size={18} />
            </div>
            <h2>Mobile check-in{branchName ? ` - ${branchName}` : ""}</h2>
          </div>
          <button type="button" className="modal-close-btn" onClick={onClose} aria-label="Close"><X size={20} /></button>
        </div>

        <div style={{ display: "flex", gap: 8, padding: "12px 24px 0", flexWrap: "wrap" }}>
          {[
            ["links", "WhatsApp links", Send],
            ["qr", "Branch QR", QrCode],
            ["log", "Location log", ListChecks],
          ].map(([key, label, Icon]) => (
            <button key={key} type="button" className={tab === key ? "btn-printz-primary" : "btn-printz-outline"} onClick={() => setTab(key)}>
              <Icon size={15} /> {label}
            </button>
          ))}
        </div>

        {error && <div style={{ backgroundColor: "#fef2f2", color: "#b91c1c", padding: "10px 24px", fontSize: 13, marginTop: 12 }}>{error}</div>}
        {note && !error && <div style={{ backgroundColor: "#ecfdf5", color: "#065f46", padding: "10px 24px", fontSize: 13, marginTop: 12 }}>{note}</div>}

        <div style={{ padding: "16px 24px 24px", maxHeight: "62vh", overflowY: "auto" }}>
          {tab === "links" && (
            <>
              <p style={{ margin: "0 0 12px", fontSize: 13.5, color: "#475569" }}>
                Creates today's personal check-in link for every active employee of this branch and sends it on WhatsApp. A new link replaces the
                one sent earlier today. Attendance is accepted only when the phone is inside the branch geofence.
              </p>
              <button type="button" className="btn-printz-primary" onClick={sendAll} disabled={busy || !branchId}>
                <Send size={15} /> {busy ? "Sending..." : "Send today's links"}
              </button>

              {linkResult && (
                <div style={{ marginTop: 16 }}>
                  <div style={{ fontSize: 13.5, marginBottom: 8 }}>
                    <b>{linkResult.sent}</b> of <b>{linkResult.total}</b> sent on WhatsApp.
                    {linkResult.sent < linkResult.total && " For the rest, copy the link or open WhatsApp with it ready to send."}
                  </div>
                  <div style={{ overflowX: "auto" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                      <thead>
                        <tr style={{ textAlign: "left", borderBottom: "1px solid #e2e8f0" }}>
                          <th style={{ padding: 6 }}>Employee</th><th style={{ padding: 6 }}>Mobile</th><th style={{ padding: 6 }}>WhatsApp</th><th style={{ padding: 6 }} />
                        </tr>
                      </thead>
                      <tbody>
                        {linkResult.rows.map((r) => (
                          <tr key={r.employeeId} style={{ borderBottom: "1px solid #f1f5f9" }}>
                            <td style={{ padding: 6 }}>{r.name} <span style={{ color: "#64748b" }}>({r.employeeCode})</span></td>
                            <td style={{ padding: 6, whiteSpace: "nowrap" }}>{r.mobile}</td>
                            <td style={{ padding: 6 }}>
                              {r.status === "SENT" ? "Sent" : r.status === "MOCK" ? "Not sent (WhatsApp not connected)" : `Failed${r.error ? `: ${r.error}` : ""}`}
                            </td>
                            <td style={{ padding: 6, whiteSpace: "nowrap" }}>
                              <button type="button" className="btn-printz-outline" onClick={() => copy(r.url)} title="Copy link"><Copy size={14} /></button>{" "}
                              <a className="btn-printz-outline" href={waLink(r.mobile, `Hi ${r.name}, mark your attendance here: ${r.url}`)} target="_blank" rel="noreferrer" title="Open WhatsApp with the link ready to send">
                                <MessageCircle size={14} />
                              </a>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}

          {tab === "qr" && (
            <>
              {notReady && (
                <div style={{ backgroundColor: "#fffbeb", color: "#92400e", padding: 12, borderRadius: 8, fontSize: 13.5, marginBottom: 12 }}>
                  This branch has no location yet, so every scan will be refused. Set the branch location in Branch Management first.
                </div>
              )}
              {qr ? (
                <div style={{ display: "flex", gap: 24, flexWrap: "wrap", alignItems: "flex-start" }}>
                  <div ref={qrBox} style={{ background: "#fff", padding: 12, borderRadius: 12, border: "1px solid #e2e8f0" }}>
                    <QRCodeSVG value={qr.url} size={240} level="M" includeMargin />
                  </div>
                  <div style={{ flex: 1, minWidth: 220, fontSize: 13.5, color: "#475569" }}>
                    <p style={{ marginTop: 0 }}>
                      Employees scan this with their phone camera, enter their employee code and mobile number, and tap what they want to do. It works
                      only inside the branch geofence ({qr.branch.radiusMeters} m).
                    </p>
                    <p>{qr.rotates ? `This code changes every ${qr.rotateMinutes} minutes. Keep this screen open at the counter.` : "This code does not change. Print it and put it up in the branch."}</p>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <button type="button" className="btn-printz-primary" onClick={printQr}><Printer size={15} /> Print poster</button>
                      <button type="button" className="btn-printz-outline" onClick={() => copy(qr.url)}><Copy size={15} /> Copy link</button>
                      <button type="button" className="btn-printz-outline" onClick={resetQr} disabled={busy}><RefreshCw size={15} /> Replace QR</button>
                    </div>
                  </div>
                </div>
              ) : (
                !error && <p style={{ color: "#64748b" }}>Loading...</p>
              )}
            </>
          )}

          {tab === "log" && (
            <>
              <div style={{ display: "flex", gap: 12, alignItems: "center", marginBottom: 10, flexWrap: "wrap" }}>
                <label style={{ fontSize: 13.5, display: "flex", gap: 6, alignItems: "center" }}>
                  <input type="checkbox" checked={onlyRejected} onChange={(e) => setOnlyRejected(e.target.checked)} /> Only turned-away attempts
                </label>
                <button type="button" className="btn-printz-outline" onClick={loadEvents}><RefreshCw size={14} /> Refresh</button>
                <span style={{ fontSize: 12.5, color: "#64748b" }}>Today</span>
              </div>
              {events.length === 0 ? (
                <p style={{ color: "#64748b", fontSize: 13.5 }}>Nothing yet today.</p>
              ) : (
                <div style={{ overflowX: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                    <thead>
                      <tr style={{ textAlign: "left", borderBottom: "1px solid #e2e8f0" }}>
                        <th style={{ padding: 6 }}>Time</th><th style={{ padding: 6 }}>Employee</th><th style={{ padding: 6 }}>What</th><th style={{ padding: 6 }}>Result</th><th style={{ padding: 6 }}>Detail</th>
                      </tr>
                    </thead>
                    <tbody>
                      {events.map((ev) => (
                        <tr key={ev._id} style={{ borderBottom: "1px solid #f1f5f9" }}>
                          <td style={{ padding: 6, whiteSpace: "nowrap" }}>{ev.time || "-"}</td>
                          <td style={{ padding: 6 }}>{ev.employee.name}</td>
                          <td style={{ padding: 6, whiteSpace: "nowrap" }}>{ACTION_LABEL[ev.action] || ev.action} <span style={{ color: "#94a3b8" }}>({ev.method === "QR" ? "QR" : ev.method === "APP" ? "app" : "link"})</span></td>
                          <td style={{ padding: 6, color: ev.result === "ACCEPTED" ? "#047857" : "#b91c1c", fontWeight: 600 }}>{ev.result === "ACCEPTED" ? "OK" : "Refused"}</td>
                          <td style={{ padding: 6 }}>
                            {ev.result === "REJECTED"
                              ? ev.message
                              : ev.action === "GO_OUT"
                              ? `${ev.outReason || "No reason"}${ev.adminNotified ? "" : " (admin not messaged)"}`
                              : ev.action === "COME_BACK"
                              ? `Away ${ev.minutesAway ?? "?"} min${ev.adminNotified ? "" : " (admin not messaged)"}`
                              : ev.distanceMeters != null ? `${ev.distanceMeters} m from the branch` : ""}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
