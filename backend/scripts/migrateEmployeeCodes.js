/**
 * One-off: convert legacy employee codes (EMP-00025) to PS<MM><YYYY><NNN> based on joining date.
 *
 *   node scripts/migrateEmployeeCodes.js           # dry run, changes nothing
 *   node scripts/migrateEmployeeCodes.js --apply   # writes changes (saves a backup mapping first)
 *
 * Also copies the new code onto linked User documents and raises the monthly
 * sequence counters so newly created employees continue after the migrated ones.
 */
const fs = require("fs");
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });
try { require("dns").setServers(["8.8.8.8", "1.1.1.1"]); } catch (_) {}
const mongoose = require("mongoose");
const Employee = require("../src/modules/employees/models/Employee");
const User = require("../src/modules/auth/models/User");
const sequenceHelper = require("../src/utils/helpers/sequence.helper");
const { periodOf, formatEmployeeCode, isNewFormat } = require("../src/utils/helpers/employeeCode.helper");

const APPLY = process.argv.includes("--apply");

(async () => {
  const uri = process.env.MONGODB_URI || process.env.MONGO_URI;
  if (!uri) throw new Error("No MongoDB URI in .env");
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000 });
  console.log(`Connected to ${mongoose.connection.host}/${mongoose.connection.name} (${APPLY ? "APPLY" : "DRY RUN"})`);

  const all = await Employee.find({}).select("employeeCode name joiningDate createdAt").lean();
  const used = {}; // period -> highest sequence already in the new format
  for (const e of all) {
    if (!isNewFormat(e.employeeCode)) continue;
    const m = String(e.employeeCode).match(/^PS(\d{2})(\d{4})(\d+)$/);
    const period = `${m[2]}-${m[1]}`;
    used[period] = Math.max(used[period] || 0, Number(m[3]));
  }

  const legacy = all
    .filter((e) => !isNewFormat(e.employeeCode))
    .sort((a, b) => new Date(a.joiningDate || a.createdAt) - new Date(b.joiningDate || b.createdAt) || String(a._id).localeCompare(String(b._id)));

  const counters = { ...used };
  const mapping = [];
  for (const e of legacy) {
    const p = periodOf(e.joiningDate || e.createdAt);
    counters[p.period] = (counters[p.period] || 0) + 1;
    mapping.push({ _id: String(e._id), name: e.name, oldCode: e.employeeCode, newCode: formatEmployeeCode(p, counters[p.period]), period: p.period });
  }

  const newCodes = new Set(mapping.map((m) => m.newCode));
  if (newCodes.size !== mapping.length) throw new Error("Generated codes are not unique, aborting");

  console.log(`Employees: ${all.length}, already new format: ${all.length - legacy.length}, to convert: ${mapping.length}`);
  for (const m of mapping) console.log(`  ${m.oldCode}  ->  ${m.newCode}   ${m.name}`);

  if (!APPLY) {
    console.log("\nDry run only. Re-run with --apply to write these changes.");
    await mongoose.disconnect();
    return;
  }

  const backup = path.join(__dirname, `employeeCodes.backup.${Date.now()}.json`);
  fs.writeFileSync(backup, JSON.stringify(mapping, null, 2));
  console.log(`Backup mapping saved: ${backup}`);

  let emps = 0;
  let users = 0;
  for (const m of mapping) {
    const r = await Employee.updateOne({ _id: m._id, employeeCode: m.oldCode }, { $set: { employeeCode: m.newCode } });
    emps += r.modifiedCount;
    const u = await User.updateMany({ employeeCode: m.oldCode }, { $set: { employeeCode: m.newCode } });
    users += u.modifiedCount;
  }
  for (const [period, last] of Object.entries(counters)) {
    await sequenceHelper.ensureMinimum("EMPLOYEE", last, { period }); // next new employee continues after `last`
  }
  console.log(`Updated ${emps} employees and ${users} user records. Sequence counters raised.`);
  await mongoose.disconnect();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
