// Government ID proofs an employee can give, and the format of each number
const GOV_ID_TYPES = Object.freeze({
  AADHAAR: { label: "Aadhaar card", re: /^\d{12}$/, hint: "12 digits" },
  PAN: { label: "PAN card", re: /^[A-Z]{5}\d{4}[A-Z]$/, hint: "for example ABCDE1234F" },
  VOTER_ID: { label: "Voter ID", re: /^[A-Z]{3}\d{7}$/, hint: "for example ABC1234567" },
  DRIVING_LICENCE: { label: "Driving licence", re: /^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,13}$/, hint: "for example KA0120110012345" },
  PASSPORT: { label: "Passport", re: /^[A-Z]\d{7}$/, hint: "for example A1234567" },
});

const ID_FILE_TYPES = Object.freeze({ "image/jpeg": ".jpg", "image/png": ".png", "application/pdf": ".pdf" });
const ID_FILE_MAX_BYTES = 500 * 1024;

const normalizeIdNumber = (v) => String(v === undefined || v === null ? "" : v).replace(/[\s-]/g, "").toUpperCase();

module.exports = { GOV_ID_TYPES, ID_FILE_TYPES, ID_FILE_MAX_BYTES, normalizeIdNumber };
