const sequenceHelper = require("./sequence.helper");

// Employee ID: PS + joining month (MM) + joining year (YYYY) + monthly sequence (NNN), e.g. PS052025001
const periodOf = (joiningDate) => {
  const d = joiningDate ? new Date(joiningDate) : new Date();
  const date = Number.isNaN(d.getTime()) ? new Date() : d;
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const yyyy = String(date.getFullYear());
  return { mm, yyyy, period: `${yyyy}-${mm}` };
};

const formatEmployeeCode = ({ mm, yyyy }, seq) => `PS${mm}${yyyy}${String(seq).padStart(3, "0")}`;

const isNewFormat = (code) => /^PS\d{6}\d{3,}$/.test(String(code || ""));

async function nextEmployeeCode(joiningDate) {
  const p = periodOf(joiningDate);
  const seq = await sequenceHelper.nextValue("EMPLOYEE", null, p.period);
  return formatEmployeeCode(p, seq);
}

module.exports = { nextEmployeeCode, periodOf, formatEmployeeCode, isNewFormat };
