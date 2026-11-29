const path = require("path");
const dns = require("dns");
const dotenv = require("dotenv");

// Ensure DNS resolution succeeds for MongoDB Atlas SRV connection strings in Windows environments
try {
  dns.setServers(["8.8.8.8", "1.1.1.1"]);
} catch (e) {
  // Ignore fallback
}

// Load backend/.env first
dotenv.config({ path: path.resolve(__dirname, "../../.env") });
// Fallback for root or environment-level .env
dotenv.config({ path: path.resolve(__dirname, "../../../.env") });
dotenv.config();

// CORS_ORIGINS is the single comma-separated origin list; CLIENT_URL is kept as a legacy alias
// (other modules read CLIENT_URL directly to build links, using the first entry).
if (process.env.CORS_ORIGINS) {
  process.env.CLIENT_URL = process.env.CORS_ORIGINS;
}

const NODE_ENV = process.env.NODE_ENV || "development";
const isProduction = NODE_ENV === "production";

const DEFAULT_INSECURE_SECRETS = new Set([
  "printz_default_access_secret_2026",
  "printz_default_refresh_secret_2026",
  "secret",
  "changeme",
  "password",
]);

function validateConfig() {
  if (isProduction) {
    const accessSecret = process.env.JWT_ACCESS_SECRET || process.env.JWT_SECRET;
    const refreshSecret = process.env.JWT_REFRESH_SECRET;

    if (!accessSecret || DEFAULT_INSECURE_SECRETS.has(accessSecret) || accessSecret.length < 32) {
      throw new Error(
        "[FATAL SECURITY ERROR] In production, JWT_ACCESS_SECRET (or JWT_SECRET) must be explicitly configured with at least 32 characters and cannot use default fallback keys."
      );
    }

    if (!refreshSecret || DEFAULT_INSECURE_SECRETS.has(refreshSecret) || refreshSecret.length < 32) {
      throw new Error(
        "[FATAL SECURITY ERROR] In production, JWT_REFRESH_SECRET must be explicitly configured with at least 32 characters and cannot use default fallback keys."
      );
    }

    if (!process.env.MONGODB_URI && !process.env.MONGO_URI) {
      throw new Error("[FATAL CONFIG ERROR] MONGODB_URI must be configured in production environment.");
    }
  }
}

// Where uploaded files are kept: "local" (the uploads folder, default) or "synology" (a Synology NAS folder
// reached through the DSM File Station web API). Only files uploaded after the switch go to the NAS.
const STORAGE_PROVIDER = String(process.env.STORAGE_PROVIDER || "local").trim().toUpperCase();

function validateStorageConfig() {
  if (STORAGE_PROVIDER === "SYNOLOGY") {
    const missing = ["SYNOLOGY_BASE_URL", "SYNOLOGY_USERNAME", "SYNOLOGY_PASSWORD", "SYNOLOGY_ROOT_PATH"].filter(
      (name) => !String(process.env[name] || "").trim()
    );
    if (missing.length) {
      throw new Error(`[CONFIG ERROR] STORAGE_PROVIDER=synology needs these settings in .env: ${missing.join(", ")}`);
    }
  } else if (STORAGE_PROVIDER !== "LOCAL") {
    throw new Error(`[CONFIG ERROR] STORAGE_PROVIDER must be "local" or "synology" (got "${process.env.STORAGE_PROVIDER}").`);
  }
}

// Run validation
validateConfig();
validateStorageConfig();

const activeMongoUri =
  process.env.MONGODB_URI ||
  process.env.MONGO_URI ||
  "mongodb://127.0.0.1:27017/printz_accounts";

module.exports = {
  PORT: process.env.PORT || 5000,
  NODE_ENV,
  isProduction,
  MONGODB_URI: activeMongoUri,
  MONGO_URI: activeMongoUri,
  JWT_ACCESS_SECRET: process.env.JWT_ACCESS_SECRET || process.env.JWT_SECRET || (isProduction ? undefined : "printz_default_access_secret_2026"),
  JWT_ACCESS_EXPIRES_IN: process.env.JWT_ACCESS_EXPIRES_IN || process.env.JWT_EXPIRES_IN || "15m",
  JWT_SECRET: process.env.JWT_SECRET || process.env.JWT_ACCESS_SECRET || (isProduction ? undefined : "printz_default_access_secret_2026"),
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || process.env.JWT_ACCESS_EXPIRES_IN || "7d",
  JWT_REFRESH_SECRET: process.env.JWT_REFRESH_SECRET || (isProduction ? undefined : "printz_default_refresh_secret_2026"),
  JWT_REFRESH_EXPIRES_IN: process.env.JWT_REFRESH_EXPIRES_IN || "30d",
  CLIENT_URL: process.env.CLIENT_URL || "http://localhost:3000,http://localhost:5173",
  UPLOAD_DIR: process.env.UPLOAD_DIR || "uploads",
  UPLOAD_ROOT: path.resolve(process.cwd(), process.env.UPLOAD_DIR || "uploads"),
  STORAGE_PROVIDER,
  SYNOLOGY_BASE_URL: String(process.env.SYNOLOGY_BASE_URL || "").trim(),
  SYNOLOGY_USERNAME: String(process.env.SYNOLOGY_USERNAME || "").trim(),
  SYNOLOGY_PASSWORD: process.env.SYNOLOGY_PASSWORD || "",
  SYNOLOGY_ROOT_PATH: String(process.env.SYNOLOGY_ROOT_PATH || "").trim(),
  SYNOLOGY_TIMEOUT_MS: Number(process.env.SYNOLOGY_TIMEOUT_MS) || 60000,
  validateConfig,
};
