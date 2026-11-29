/**
 * WhatsApp messages for geofenced attendance, behind one small interface so the provider can be swapped:
 *
 *   sendCheckInLink({ to, employeeName, branchName, link })
 *   sendAdminAlert({ to, text, employeeName, branchName, event, time })
 *
 * Both resolve to { status: "SENT" | "MOCK" | "FAILED", provider, messageId?, error? } and never throw, so a messaging
 * problem can never block an attendance record.
 *
 * Providers (ATTENDANCE_WHATSAPP_PROVIDER):
 *   aisensy  AiSensy campaign API. Needs AISENSY_API_KEY and the campaign names below.
 *   log      Nothing is sent; the message is printed in the server log (and the link is shown in the dashboard).
 * When the variable is empty: "aisensy" if AISENSY_API_KEY is set, otherwise "log".
 *
 * AiSensy settings
 *   AISENSY_API_KEY                    project API key
 *   AISENSY_API_URL                    default https://backend.aisensy.com/campaign/t1/api/v2
 *   AISENSY_CAMPAIGN_CHECKIN_LINK      approved template: {{1}} employee name, {{2}} branch, {{3}} link
 *   AISENSY_CAMPAIGN_ADMIN_ALERT       approved template: {{1}} employee name, {{2}} branch, {{3}} what happened, {{4}} time
 */

const DEFAULT_AISENSY_URL = "https://backend.aisensy.com/campaign/t1/api/v2";

const providerName = () => {
  const v = String(process.env.ATTENDANCE_WHATSAPP_PROVIDER || "").trim().toLowerCase();
  if (v) return v;
  return process.env.AISENSY_API_KEY ? "aisensy" : "log";
};

/** 10-digit Indian numbers get the 91 prefix; AiSensy wants digits only. */
function toDestination(mobile) {
  let digits = String(mobile || "").replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  if (digits.length === 10) digits = `91${digits}`;
  return digits.length >= 11 && digits.length <= 15 ? digits : "";
}

async function postJson(url, payload, timeoutMs = 10000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const text = await res.text();
    let body;
    try {
      body = JSON.parse(text);
    } catch (_) {
      body = { raw: text };
    }
    return { ok: res.ok, status: res.status, body };
  } finally {
    clearTimeout(timer);
  }
}

async function sendAiSensy({ campaignEnv, to, userName, templateParams }) {
  const apiKey = process.env.AISENSY_API_KEY;
  const campaignName = process.env[campaignEnv];
  if (!apiKey) return { status: "FAILED", provider: "aisensy", error: "AISENSY_API_KEY is not set." };
  if (!campaignName) return { status: "FAILED", provider: "aisensy", error: `${campaignEnv} is not set.` };
  const destination = toDestination(to);
  if (!destination) return { status: "FAILED", provider: "aisensy", error: "The mobile number is not valid for WhatsApp." };

  try {
    const result = await postJson(process.env.AISENSY_API_URL || DEFAULT_AISENSY_URL, {
      apiKey,
      campaignName,
      destination,
      userName: userName || "PrintZ",
      source: "printz-attendance",
      templateParams: templateParams.map((p) => String(p)),
      media: {},
      buttons: [],
      carouselCards: [],
      location: {},
      paramsFallbackValue: {},
    });
    if (!result.ok) {
      const detail = result.body && (result.body.message || result.body.error || result.body.raw);
      return { status: "FAILED", provider: "aisensy", error: `AiSensy refused the message (${result.status}): ${detail || "no detail"}` };
    }
    return { status: "SENT", provider: "aisensy", messageId: (result.body && (result.body.submitted_message_id || result.body.id)) || null };
  } catch (e) {
    return { status: "FAILED", provider: "aisensy", error: e.name === "AbortError" ? "AiSensy did not answer in time." : e.message };
  }
}

function logOnly(label, to, text) {
  if (process.env.NODE_ENV !== "test") {
    console.log(`[ATTENDANCE WHATSAPP - log mode, not sent] ${label} to=${to || "-"}\n${text}`);
  }
  return { status: "MOCK", provider: "log" };
}

async function sendCheckInLink({ to, employeeName, branchName, link }) {
  try {
    if (providerName() === "aisensy") {
      return await sendAiSensy({
        campaignEnv: "AISENSY_CAMPAIGN_CHECKIN_LINK",
        to,
        userName: employeeName,
        templateParams: [employeeName, branchName, link],
      });
    }
    return logOnly("check-in link", to, `Hi ${employeeName}, mark your attendance at ${branchName}: ${link}`);
  } catch (e) {
    return { status: "FAILED", provider: providerName(), error: e.message };
  }
}

async function sendAdminAlert({ to, text, employeeName, branchName, event, time }) {
  try {
    if (providerName() === "aisensy") {
      return await sendAiSensy({
        campaignEnv: "AISENSY_CAMPAIGN_ADMIN_ALERT",
        to,
        userName: "PrintZ Admin",
        templateParams: [employeeName, branchName, event, time],
      });
    }
    return logOnly("admin alert", to, text);
  } catch (e) {
    return { status: "FAILED", provider: providerName(), error: e.message };
  }
}

module.exports = { sendCheckInLink, sendAdminAlert, toDestination, providerName };
