import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { publicCheckInApi } from "../api/attendanceApi";
import "../styles/checkin.css";

/**
 * The page an employee opens on their phone, from the WhatsApp link (/checkin/:token) or by scanning the branch QR
 * (/checkin/qr/:qrToken). No sign-in. The phone's position is read only when a button is tapped, and the server decides
 * whether it is close enough to the branch.
 */

const ACTION_TEXT = {
  CHECK_IN: { label: "Check in", busy: "Checking in..." },
  CHECK_OUT: { label: "Check out", busy: "Checking out..." },
  GO_OUT: { label: "Going out", busy: "Saving..." },
  COME_BACK: { label: "I'm back", busy: "Checking..." },
};
const OUT_REASONS = ["Lunch / tea", "Bank", "Delivery", "Buying material", "Customer visit", "Personal", "Other"];

const errorText = (e, fallback) => e?.response?.data?.message || e?.message || fallback;

/** Reads the phone's position once. Resolves { lat, lng, accuracy } or rejects with a message a person can act on. */
function getPosition() {
  return new Promise((resolve, reject) => {
    if (!window.isSecureContext) {
      reject(new Error("This page must be opened from a secure (https) link to use your location. Ask your manager for the correct link."));
      return;
    }
    if (!navigator.geolocation) {
      reject(new Error("This phone or browser cannot share its location."));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy }),
      (err) => {
        if (err.code === 1) reject(new Error("Location is blocked. Allow location for this page in your browser settings, then tap the button again."));
        else if (err.code === 3) reject(new Error("Your phone took too long to find its location. Turn on GPS, go near a window, and try again."));
        else reject(new Error("Your location could not be found. Turn on GPS (high accuracy) and try again."));
      },
      { enableHighAccuracy: true, timeout: 25000, maximumAge: 0 }
    );
  });
}

export default function CheckInPage() {
  const { token, qrToken } = useParams();
  const isQr = Boolean(qrToken);

  const [loading, setLoading] = useState(true);
  const [fatal, setFatal] = useState("");
  const [context, setContext] = useState(null); // { employee?, branch?, state? }
  const [identity, setIdentity] = useState({ employeeCode: "", mobile: "" });
  const [identified, setIdentified] = useState(false); // QR flow: code + mobile accepted
  const [busy, setBusy] = useState("");
  const [result, setResult] = useState(null); // { ok, message }
  const [reasonChoice, setReasonChoice] = useState(OUT_REASONS[0]);
  const [reasonText, setReasonText] = useState("");
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setFatal("");
    try {
      if (isQr) {
        const ctx = await publicCheckInApi.qrContext(qrToken);
        let code = "";
        try {
          code = localStorage.getItem("printz_checkin_code") || "";
        } catch (_) {
          /* private mode: nothing to remember */
        }
        setIdentity((p) => ({ ...p, employeeCode: p.employeeCode || code }));
        setContext(ctx);
      } else {
        setContext(await publicCheckInApi.linkContext(token));
      }
    } catch (e) {
      setFatal(errorText(e, "This link could not be opened."));
    } finally {
      setLoading(false);
    }
  }, [isQr, qrToken, token]);

  useEffect(() => {
    load();
  }, [load]);

  const identify = async (e) => {
    e.preventDefault();
    setResult(null);
    setBusy("LOOKUP");
    try {
      const found = await publicCheckInApi.qrLookup(qrToken, identity);
      setContext((c) => ({ ...c, employee: found.employee, state: found.state }));
      setIdentified(true);
      try {
        localStorage.setItem("printz_checkin_code", identity.employeeCode.trim());
      } catch (_) {
        /* ignore */
      }
    } catch (err) {
      setResult({ ok: false, message: errorText(err, "Could not find you.") });
    } finally {
      setBusy("");
    }
  };

  const act = async (action) => {
    setResult(null);
    setBusy(action);
    try {
      const position = await getPosition();
      const reason = action === "GO_OUT" ? (reasonChoice === "Other" ? reasonText.trim() || "Other" : reasonChoice) : undefined;
      const body = { action, ...position, reason };
      const done = isQr
        ? await publicCheckInApi.qrPunch(qrToken, { ...body, employeeCode: identity.employeeCode, mobile: identity.mobile })
        : await publicCheckInApi.linkPunch(token, body);
      setResult({ ok: true, message: done.message });
      setContext((c) => ({ ...c, state: done.state }));
    } catch (err) {
      setResult({ ok: false, message: errorText(err, "Could not complete that.") });
    } finally {
      setBusy("");
    }
  };

  const state = context?.state;
  const branchName = context?.branch?.name;
  const employee = context?.employee;
  const timeText = now.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
  const dateText = now.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Kolkata" });
  const ready = !isQr || identified;

  return (
    <div className="ci-page">
      <div className="ci-card">
        <div className="ci-brand">PrintZ Attendance</div>

        {loading ? (
          <p className="ci-muted">Opening...</p>
        ) : fatal ? (
          <div className="ci-result ci-bad" role="alert">{fatal}</div>
        ) : (
          <>
            <div className="ci-clock">{timeText}</div>
            <div className="ci-date">{dateText}</div>
            {branchName && <div className="ci-branch">{branchName}</div>}
            {context?.branch && context.branch.configured === false && (
              <div className="ci-result ci-bad" role="alert">
                This branch's location has not been set up yet, so attendance cannot be marked. Please tell your admin.
              </div>
            )}

            {isQr && !identified && (
              <form onSubmit={identify} className="ci-form">
                <label className="ci-label" htmlFor="ci-code">Employee code</label>
                <input
                  id="ci-code"
                  className="ci-input"
                  autoComplete="off"
                  autoCapitalize="characters"
                  value={identity.employeeCode}
                  onChange={(e) => setIdentity((p) => ({ ...p, employeeCode: e.target.value }))}
                  placeholder="e.g. EMP-00008"
                  required
                />
                <label className="ci-label" htmlFor="ci-mobile">Your mobile number</label>
                <input
                  id="ci-mobile"
                  className="ci-input"
                  inputMode="numeric"
                  autoComplete="tel"
                  maxLength={14}
                  value={identity.mobile}
                  onChange={(e) => setIdentity((p) => ({ ...p, mobile: e.target.value.replace(/[^\d+ ]/g, "") }))}
                  placeholder="10-digit mobile"
                  required
                />
                <button type="submit" className="ci-btn ci-btn-primary" disabled={Boolean(busy)}>
                  {busy === "LOOKUP" ? "Checking..." : "Continue"}
                </button>
              </form>
            )}

            {ready && employee && (
              <>
                <div className="ci-hello">Hi {employee.name}</div>
                <div className="ci-status">
                  {state?.checkIn ? <span>In: <b>{state.checkIn}</b></span> : <span>Not checked in yet</span>}
                  {state?.checkOut && <span>Out: <b>{state.checkOut}</b></span>}
                  {state?.isOut && <span className="ci-out">Out of shop since {state.outSince}{state.outReason ? ` (${state.outReason})` : ""}</span>}
                </div>

                {state?.allowedActions?.includes("GO_OUT") && (
                  <div className="ci-form">
                    <label className="ci-label" htmlFor="ci-reason">If you are stepping out, why?</label>
                    <select id="ci-reason" className="ci-input" value={reasonChoice} onChange={(e) => setReasonChoice(e.target.value)}>
                      {OUT_REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
                    </select>
                    {reasonChoice === "Other" && (
                      <input className="ci-input" maxLength={80} placeholder="Short reason" value={reasonText} onChange={(e) => setReasonText(e.target.value)} />
                    )}
                  </div>
                )}

                <div className="ci-actions">
                  {(state?.allowedActions || []).map((action) => (
                    <button
                      key={action}
                      type="button"
                      className={`ci-btn ${action === "CHECK_IN" || action === "COME_BACK" ? "ci-btn-primary" : action === "GO_OUT" ? "ci-btn-amber" : "ci-btn-dark"}`}
                      disabled={Boolean(busy) || context?.branch?.configured === false}
                      onClick={() => act(action)}
                    >
                      {busy === action ? ACTION_TEXT[action].busy : ACTION_TEXT[action].label}
                    </button>
                  ))}
                  {state && state.allowedActions.length === 0 && (
                    <div className="ci-result ci-ok">You are done for today. Thank you!</div>
                  )}
                </div>
                {busy && busy !== "LOOKUP" && <p className="ci-muted">Finding your location... please keep this page open.</p>}
              </>
            )}

            {result && (
              <div className={`ci-result ${result.ok ? "ci-ok" : "ci-bad"}`} role={result.ok ? "status" : "alert"}>
                {result.message}
              </div>
            )}

            <p className="ci-privacy">
              Your location is read only at the moment you tap a button, to confirm you are at the branch. It is not tracked in between.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
