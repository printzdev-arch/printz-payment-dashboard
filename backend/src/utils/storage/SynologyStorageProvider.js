const path = require("path");
const crypto = require("crypto");
const { Readable } = require("stream");

/** multipart/form-data body: text fields first, then one file part, closed with "--boundary--\r\n". */
function buildMultipart(fields, file) {
  const boundary = `----PrintzForm${crypto.randomBytes(12).toString("hex")}`;
  const clean = (s) => String(s).replace(/[\r\n"]/g, "_");
  const parts = [];
  for (const [name, value] of Object.entries(fields)) {
    parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${clean(name)}"\r\n\r\n${value}\r\n`, "utf8"));
  }
  parts.push(
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="${clean(file.name)}"; filename="${clean(file.fileName)}"\r\n` +
        `Content-Type: ${clean(file.mimeType)}\r\n\r\n`,
      "utf8"
    ),
    file.content,
    Buffer.from(`\r\n--${boundary}--\r\n`, "utf8")
  );
  return { body: Buffer.concat(parts), contentType: `multipart/form-data; boundary=${boundary}` };
}

// File Station error codes that mean "log in again": 106 session timeout, 107 session interrupted, 119 SID not found.
const SESSION_ERROR_CODES = new Set([106, 107, 119]);
// 408: no such file or directory
const NOT_FOUND_CODE = 408;

/**
 * Keeps files in a folder of a Synology NAS, through the DSM File Station web API
 * (https://<quickconnect-id>.quickconnect.to/webapi/entry.cgi, or any direct DSM address).
 *
 * Needs a DSM account that may read/write the shared folder and has 2-step verification turned off.
 * The session id is kept in memory and a new login happens by itself when DSM says it expired.
 */
class SynologyStorageProvider {
  constructor({ baseUrl, username, password, rootPath, timeoutMs = 60000 }) {
    this.name = "SYNOLOGY";
    this.endpoint = `${String(baseUrl).replace(/\/+$/, "")}/webapi/entry.cgi`;
    this.username = username;
    this.password = password;
    this.rootPath = `/${String(rootPath).replace(/^\/+|\/+$/g, "")}`;
    this.timeoutMs = timeoutMs;
    this.sid = null;
    this.loginInFlight = null;
  }

  remotePath(key) {
    return path.posix.join(this.rootPath, key);
  }

  _fetch(url, init = {}) {
    return fetch(url, { ...init, signal: AbortSignal.timeout(this.timeoutMs) });
  }

  async _login() {
    // Several requests can need a login at once; they all wait for the same one
    if (!this.loginInFlight) {
      this.loginInFlight = (async () => {
        const body = new URLSearchParams({
          api: "SYNO.API.Auth",
          version: "6",
          method: "login",
          account: this.username,
          passwd: this.password,
          session: "FileStation",
          format: "sid",
        });
        const res = await this._fetch(this.endpoint, { method: "POST", body });
        const json = await res.json().catch(() => null);
        if (!json?.success || !json.data?.sid) {
          const code = json?.error?.code;
          throw new Error(
            `Synology login failed${code !== undefined ? ` (error ${code})` : ` (HTTP ${res.status})`}. ` +
              "Check SYNOLOGY_USERNAME / SYNOLOGY_PASSWORD, and that 2-step verification is off for this account."
          );
        }
        this.sid = json.data.sid;
      })().finally(() => {
        this.loginInFlight = null;
      });
    }
    return this.loginInFlight;
  }

  /**
   * Runs `send(sid)`, which must return { json } (an API answer) or { res } (a raw response). When DSM says the
   * session is gone, logs in again and runs it once more.
   */
  async _withSession(send) {
    if (!this.sid) await this._login();
    let out = await send(this.sid);
    if (out.json && !out.json.success && SESSION_ERROR_CODES.has(out.json.error?.code)) {
      this.sid = null;
      await this._login();
      out = await send(this.sid);
    }
    return out;
  }

  _apiError(action, json) {
    return new Error(`Synology ${action} failed (error ${json?.error?.code ?? "unknown"}).`);
  }

  async save(key, buffer, { mimeType } = {}) {
    const remote = this.remotePath(key);
    // The request body is built here instead of with FormData: Node 18's FormData ends the body without the final
    // CRLF after the closing boundary, and DSM then cuts the last 2 bytes off every uploaded file.
    const { body, contentType } = buildMultipart(
      { path: path.posix.dirname(remote), create_parents: "true", overwrite: "true" }, // File Station wants the file part last
      { name: "file", fileName: path.posix.basename(remote), mimeType: mimeType || "application/octet-stream", content: buffer }
    );
    const out = await this._withSession(async (sid) => {
      const res = await this._fetch(
        `${this.endpoint}?api=SYNO.FileStation.Upload&version=2&method=upload&_sid=${encodeURIComponent(sid)}`,
        { method: "POST", headers: { "content-type": contentType }, body }
      );
      return { json: await res.json().catch(() => ({ success: false, error: { code: `HTTP ${res.status}` } })) };
    });
    if (!out.json.success) throw this._apiError("upload", out.json);
  }

  /** { stream, size } or null when the file does not exist. */
  async open(key) {
    const remote = this.remotePath(key);
    const out = await this._withSession(async (sid) => {
      const query = new URLSearchParams({
        api: "SYNO.FileStation.Download",
        version: "2",
        method: "download",
        path: JSON.stringify([remote]),
        mode: "download",
        _sid: sid,
      });
      const res = await this._fetch(`${this.endpoint}?${query}`);
      // A failed download is still HTTP 200, with a JSON error body instead of the file
      if ((res.headers.get("content-type") || "").includes("application/json")) {
        return { json: await res.json().catch(() => ({ success: false, error: {} })) };
      }
      return { res };
    });

    if (out.json) {
      if (out.json.error?.code === NOT_FOUND_CODE) return null;
      throw this._apiError("download", out.json);
    }
    if (out.res.status === 404) return null;
    if (!out.res.ok || !out.res.body) throw new Error(`Synology download failed (HTTP ${out.res.status}).`);
    const length = Number(out.res.headers.get("content-length"));
    return { stream: Readable.fromWeb(out.res.body), size: Number.isFinite(length) && length > 0 ? length : null };
  }

  async remove(key) {
    const remote = this.remotePath(key);
    const out = await this._withSession(async (sid) => {
      const body = new URLSearchParams({
        api: "SYNO.FileStation.Delete",
        version: "2",
        method: "delete",
        path: JSON.stringify([remote]),
        _sid: sid,
      });
      const res = await this._fetch(this.endpoint, { method: "POST", body });
      return { json: await res.json().catch(() => ({ success: false, error: { code: `HTTP ${res.status}` } })) };
    });
    if (!out.json.success && out.json.error?.code !== NOT_FOUND_CODE) throw this._apiError("delete", out.json);
  }
}

module.exports = SynologyStorageProvider;
