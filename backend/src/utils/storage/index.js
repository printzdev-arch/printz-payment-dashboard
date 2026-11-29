const env = require("../../config/env");
const LocalStorageProvider = require("./LocalStorageProvider");
const SynologyStorageProvider = require("./SynologyStorageProvider");

/**
 * One place that knows where uploaded files live.
 *
 * Files are addressed by a relative "key" such as `SALE_ORDER/<id>/<uuid>-art.pdf` or `proofs/proof_1.png`.
 * The browser reaches any of them at `/uploads/<key>` (see middleware/request/uploadsServe.middleware.js), so
 * stored URLs look the same whichever provider holds the file.
 *
 * New files go to the provider chosen by STORAGE_PROVIDER. Files saved earlier stay on the local disk and keep
 * working: reads without a provider hint look on the local disk first, then on the NAS.
 */

const local = new LocalStorageProvider(env.UPLOAD_ROOT);
const synology =
  env.STORAGE_PROVIDER === "SYNOLOGY"
    ? new SynologyStorageProvider({
        baseUrl: env.SYNOLOGY_BASE_URL,
        username: env.SYNOLOGY_USERNAME,
        password: env.SYNOLOGY_PASSWORD,
        rootPath: env.SYNOLOGY_ROOT_PATH,
        timeoutMs: env.SYNOLOGY_TIMEOUT_MS,
      })
    : null;

const byName = { LOCAL: local, ...(synology ? { SYNOLOGY: synology } : {}) };
const active = synology || local;

/** One safe path segment: letters, digits, dot, dash, underscore. Never "." or "..". */
function cleanSegment(value, fallback = "_") {
  const cleaned = String(value ?? "")
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .replace(/^\.+/, "_");
  return cleaned || fallback;
}

/** Key from a stored value: no leading "/uploads/", no "." or ".." parts. null when it is not usable. */
function normalizeKey(value) {
  if (typeof value !== "string" || value.includes("\0")) return null;
  const parts = value
    .replace(/^\/?uploads\//i, "")
    .split(/[\\/]+/)
    .filter(Boolean);
  if (parts.length === 0 || parts.some((p) => p === "." || p === "..")) return null;
  return parts.join("/");
}

/** Saves `buffer` under `key` with the active provider. Returns the provider name, key and public path. */
async function save(key, buffer, { mimeType } = {}) {
  const safe = normalizeKey(key);
  if (!safe) throw new Error("Invalid storage key.");
  await active.save(safe, buffer, { mimeType });
  return { provider: active.name, storageKey: safe, publicPath: `/uploads/${safe}` };
}

/** { stream, size } or null. `provider` is the one recorded with the file; without it, local disk then NAS. */
async function open(key, provider = null) {
  const safe = normalizeKey(key);
  if (!safe) return null;
  const wanted = provider ? [byName[String(provider).toUpperCase()]] : [local, synology];
  for (const p of wanted.filter(Boolean)) {
    const file = await p.open(safe);
    if (file) return file;
  }
  return null;
}

/** Removes the file from the given provider (or from every provider when none is given). Missing files are fine. */
async function remove(key, provider = null) {
  const safe = normalizeKey(key);
  if (!safe) return;
  const targets = provider ? [byName[String(provider).toUpperCase()]] : [local, synology];
  for (const p of targets.filter(Boolean)) await p.remove(safe);
}

/** Sends a { stream, size } result as an HTTP response, with an optional download file name. */
function sendFile(res, file, { fileName, contentType } = {}) {
  if (fileName) res.attachment(fileName); // also sets Content-Type from the extension
  else if (contentType) res.type(contentType);
  if (file.size) res.setHeader("Content-Length", file.size);
  return new Promise((resolve, reject) => {
    file.stream.on("error", (err) => {
      if (res.headersSent) res.destroy(err);
      reject(err);
    });
    file.stream.on("end", resolve);
    file.stream.pipe(res);
  });
}

module.exports = {
  activeProvider: active.name,
  hasRemote: Boolean(synology),
  cleanSegment,
  normalizeKey,
  save,
  open,
  remove,
  sendFile,
};
