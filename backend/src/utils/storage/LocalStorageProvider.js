const fs = require("fs");
const path = require("path");

/** Keeps files in a folder on the API server's disk (the original behaviour). */
class LocalStorageProvider {
  constructor(rootDir) {
    this.name = "LOCAL";
    this.root = path.resolve(rootDir);
  }

  /** Absolute path for a key; null when the key would leave the root folder. */
  resolve(key) {
    const target = path.resolve(this.root, key);
    return target.startsWith(this.root + path.sep) ? target : null;
  }

  async save(key, buffer) {
    const target = this.resolve(key);
    if (!target) throw new Error("Invalid storage key.");
    await fs.promises.mkdir(path.dirname(target), { recursive: true });
    await fs.promises.writeFile(target, buffer);
  }

  /** { stream, size } or null when the file does not exist. */
  async open(key) {
    const target = this.resolve(key);
    if (!target) return null;
    try {
      const stat = await fs.promises.stat(target);
      if (!stat.isFile()) return null;
      return { stream: fs.createReadStream(target), size: stat.size };
    } catch {
      return null;
    }
  }

  async remove(key) {
    const target = this.resolve(key);
    if (!target) return;
    await fs.promises.unlink(target).catch((err) => {
      if (err.code !== "ENOENT") throw err;
    });
  }
}

module.exports = LocalStorageProvider;
