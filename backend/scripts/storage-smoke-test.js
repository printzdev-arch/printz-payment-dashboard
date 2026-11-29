/**
 * Checks the file storage set in .env: saves a small file, reads it back, compares it, and deletes it.
 *
 *   cd backend
 *   npm run storage:test
 *
 * With STORAGE_PROVIDER=synology this logs in to the NAS with SYNOLOGY_USERNAME / SYNOLOGY_PASSWORD and writes
 * `_smoke-test/<time>.txt` under SYNOLOGY_ROOT_PATH.
 */
require("dotenv").config();
const storage = require("../src/utils/storage");

async function readAll(stream) {
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  return Buffer.concat(chunks);
}

(async () => {
  console.log(`Storage provider: ${storage.activeProvider}`);
  const key = `_smoke-test/${Date.now()}.txt`;
  const content = Buffer.from(`Printz storage test ${new Date().toISOString()}`);

  const saved = await storage.save(key, content, { mimeType: "text/plain" });
  console.log(`1. saved     -> ${saved.provider}:${saved.storageKey}`);

  const file = await storage.open(saved.storageKey, saved.provider);
  if (!file) throw new Error("File was saved but could not be opened.");
  const back = await readAll(file.stream);
  if (!back.equals(content)) throw new Error("File content read back is different from what was saved.");
  console.log(`2. read back -> ${back.length} bytes, content matches`);

  await storage.remove(saved.storageKey, saved.provider);
  const gone = await storage.open(saved.storageKey, saved.provider);
  if (gone) {
    gone.stream.destroy();
    throw new Error("File was still there after delete.");
  }
  console.log("3. deleted   -> file is gone");
  console.log("\nStorage is working.");
})().catch((err) => {
  console.error(`\nStorage test failed: ${err.message}`);
  process.exit(1);
});
