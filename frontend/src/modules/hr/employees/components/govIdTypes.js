// Government ID proofs an employee can give, and the format of each number (kept in step with the backend)
export const GOV_ID_TYPES = [
  { value: "AADHAAR", label: "Aadhaar card", re: /^\d{12}$/, hint: "12 digits", digitsOnly: true, max: 12 },
  { value: "PAN", label: "PAN card", re: /^[A-Z]{5}\d{4}[A-Z]$/, hint: "for example ABCDE1234F", max: 10 },
  { value: "VOTER_ID", label: "Voter ID", re: /^[A-Z]{3}\d{7}$/, hint: "for example ABC1234567", max: 10 },
  { value: "DRIVING_LICENCE", label: "Driving licence", re: /^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,13}$/, hint: "for example KA0120110012345", max: 16 },
  { value: "PASSPORT", label: "Passport", re: /^[A-Z]\d{7}$/, hint: "for example A1234567", max: 8 },
];

export const ID_FILE_ACCEPT = "image/jpeg,image/png,application/pdf";
export const ID_FILE_MAX_BYTES = 500 * 1024;
export const idTypeOf = (value) => GOV_ID_TYPES.find((t) => t.value === value) || null;
