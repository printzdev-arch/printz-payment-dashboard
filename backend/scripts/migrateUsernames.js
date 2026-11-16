/**
 * One-off: logins now sign in with a username instead of an email.
 *   - login linked to an employee  -> username = the employee ID (lowercase, e.g. ps052025001)
 *   - admin login without employee -> adminprintz
 *   - super admin login            -> superadminprintz
 *
 *   node scripts/migrateUsernames.js           # dry run, changes nothing
 *   node scripts/migrateUsernames.js --apply   # writes changes (saves a backup first)
 */
const fs = require("fs");
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });
try { require("dns").setServers(["8.8.8.8", "1.1.1.1"]); } catch (_) {}
const mongoose = require("mongoose");
const Employee = require("../src/modules/employees/models/Employee");
const User = require("../src/modules/auth/models/User");
const Role = require("../src/modules/auth/models/Role");

const APPLY = process.argv.includes("--apply");

(async () => {
  const uri = process.env.MONGODB_URI || process.env.MONGO_URI;
  if (!uri) throw new Error("No MongoDB URI in .env");
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000 });
  console.log(`Connected to ${mongoose.connection.host}/${mongoose.connection.name} (${APPLY ? "APPLY" : "DRY RUN"})`);

  const users = await User.find({}).select("name email username role roleIds employeeId status").lean();
  const roles = await Role.find({}).select("code").lean();
  const roleCode = new Map(roles.map((r) => [String(r._id), String(r.code || "").toUpperCase()]));

  const plan = [];
  const taken = new Map(); // username -> user id
  const skipped = [];

  for (const u of users) {
    let username = "";
    let reason = "";
    if (u.employeeId) {
      const emp = await Employee.findById(u.employeeId).select("employeeCode").lean();
      username = String(emp?.employeeCode || "").toLowerCase();
      reason = "employee ID";
    } else if (String(u.email).toLowerCase() === "admin@gmail.com") {
      username = "adminprintz"; reason = "admin";
    } else if (String(u.email).toLowerCase() === "superadmin@printz.com") {
      username = "superadminprintz"; reason = "super admin";
    } else {
      // Other logins with no employee keep their username (or use their email until an admin renames them)
      username = String(u.username || u.email || "").toLowerCase(); reason = "kept";
    }
    if (!username) { skipped.push({ id: u._id, name: u.name, email: u.email, why: "no employee ID" }); continue; }
    if (taken.has(username)) { skipped.push({ id: u._id, name: u.name, email: u.email, why: `username ${username} already planned for ${taken.get(username)}` }); continue; }
    taken.set(username, u._id);
    plan.push({ id: u._id, name: u.name, email: u.email, role: u.role, from: u.username || "", to: username, reason });
  }

  console.table(plan.map((p) => ({ name: p.name, role: p.role, email: p.email, from: p.from, to: p.to, reason: p.reason })));
  if (skipped.length) { console.log("SKIPPED:"); console.table(skipped); }

  if (APPLY) {
    const backup = path.join(__dirname, `usernames.backup.${Date.now()}.json`);
    fs.writeFileSync(backup, JSON.stringify(plan, null, 2));
    for (const p of plan) await User.updateOne({ _id: p.id }, { $set: { username: p.to } });
    console.log(`Updated ${plan.length} logins. Backup: ${backup}`);
  } else {
    console.log("Dry run only. Re-run with --apply to write.");
  }
  await mongoose.disconnect();
})().catch((e) => { console.error(e); process.exit(1); });
