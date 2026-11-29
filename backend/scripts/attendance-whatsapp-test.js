/**
 * Sends the two attendance WhatsApp messages to ONE number, to check the AiSensy setup.
 *
 *   node scripts/attendance-whatsapp-test.js 9876543210
 *
 * Reads backend/.env (ATTENDANCE_WHATSAPP_PROVIDER, AISENSY_API_KEY, AISENSY_CAMPAIGN_CHECKIN_LINK,
 * AISENSY_CAMPAIGN_ADMIN_ALERT). It does not touch the database or any attendance record.
 */
require("dotenv").config();
const messenger = require("../src/utils/integrations/attendanceMessenger");

(async () => {
  const mobile = process.argv[2];
  if (!mobile) {
    console.error("Usage: node scripts/attendance-whatsapp-test.js <10-digit mobile>");
    process.exit(1);
  }
  const base = String(process.env.ATTENDANCE_PUBLIC_URL || process.env.APP_URL || "http://localhost:5173").replace(/\/+$/, "");
  console.log(`Provider: ${messenger.providerName()}   Destination: ${messenger.toDestination(mobile) || "(not a valid number)"}`);
  console.log(`The test link will be: ${base}/checkin/TEST-TOKEN-NOT-VALID\n`);

  const link = await messenger.sendCheckInLink({
    to: mobile,
    employeeName: "Test Employee",
    branchName: "Test Branch",
    link: `${base}/checkin/TEST-TOKEN-NOT-VALID`,
  });
  console.log("Check-in link message:", link);

  const alert = await messenger.sendAdminAlert({
    to: mobile,
    text: "Test Employee (EMP-TEST) at Test Branch: left the shop (Bank) at 12:30.",
    employeeName: "Test Employee",
    branchName: "Test Branch",
    event: "left the shop (Bank)",
    time: "12:30",
  });
  console.log("Admin alert message:  ", alert);
  process.exit(link.status === "FAILED" || alert.status === "FAILED" ? 1 : 0);
})();
