const path = require("path");
const storage = require("../../utils/storage");

/**
 * Serves `/uploads/<key>` for files kept on the NAS. It is mounted after express.static, so a file that is still on
 * the local disk (anything uploaded before the NAS was switched on) is served by express.static first and never
 * gets here. Like the old static folder it needs no login, so <img> tags and WhatsApp can fetch design previews.
 * Names contain a random id, so they cannot be guessed.
 */
async function serveRemoteUploads(req, res, next) {
  if (!storage.hasRemote || (req.method !== "GET" && req.method !== "HEAD")) return next();

  let decoded;
  try {
    decoded = decodeURIComponent(req.path);
  } catch {
    return next();
  }
  const key = storage.normalizeKey(decoded);
  if (!key) return next();

  try {
    const file = await storage.open(key, "SYNOLOGY");
    if (!file) return next();
    if (req.method === "HEAD") {
      file.stream.destroy();
      res.type(path.extname(key)); // an extension, not the whole key: express reads a value with "/" as a MIME type
      if (file.size) res.setHeader("Content-Length", file.size);
      return res.end();
    }
    res.setHeader("Cache-Control", "public, max-age=3600");
    return await storage.sendFile(res, file, { contentType: path.extname(key) });
  } catch (err) {
    return next(err);
  }
}

module.exports = { serveRemoteUploads };
