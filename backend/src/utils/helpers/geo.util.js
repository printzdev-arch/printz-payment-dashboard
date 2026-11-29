/**
 * Location maths for geofenced attendance. Pure functions: no database, no request.
 *
 * The browser reports where the phone thinks it is (latitude, longitude) and how sure it is (accuracy, in metres:
 * the true position is within that distance, about 68% of the time). The server alone decides whether that counts
 * as "at the branch". Nothing the browser says about the verdict is trusted.
 */

const EARTH_RADIUS_M = 6371008.8;
const toRad = (deg) => (deg * Math.PI) / 180;

const DEFAULT_RADIUS_M = 100;
const MIN_RADIUS_M = 20;
const MAX_RADIUS_M = 2000;
// A fix worse than this is a cell-tower or Wi-Fi guess, not a GPS reading: the phone could be a street away.
const DEFAULT_MAX_ACCURACY_M = 100;

const isNum = (v) => typeof v === "number" && Number.isFinite(v);

/** True when the pair is a real position on Earth (and not the "0,0" a broken GPS reports). */
function isValidCoordinate(lat, lng) {
  if (!isNum(lat) || !isNum(lng)) return false;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return false;
  return !(lat === 0 && lng === 0);
}

/** Great-circle distance between two points, in metres (haversine). */
function distanceMeters(lat1, lng1, lat2, lng2) {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** The branch's saved centre, or null when the branch has no usable location yet. */
function getBranchCenter(branch) {
  const loc = branch && branch.geo;
  if (!loc) return null;
  const lat = Number(loc.lat);
  const lng = Number(loc.lng);
  if (loc.lat === null || loc.lng === null || loc.lat === undefined || loc.lng === undefined) return null;
  return isValidCoordinate(lat, lng) ? { lat, lng } : null;
}

function getBranchRadius(branch) {
  const r = Number(branch && branch.geofenceRadiusMeters);
  if (!isNum(r) || r <= 0) return DEFAULT_RADIUS_M;
  return Math.min(MAX_RADIUS_M, Math.max(MIN_RADIUS_M, r));
}

/**
 * Decides whether a reported position is inside a branch's geofence.
 *
 * Returns { allowed, code, message, distanceMeters, radiusMeters, accuracyMeters }.
 * `code` is one of: INSIDE, OUTSIDE, NO_LOCATION, BAD_LOCATION, LOW_ACCURACY, BRANCH_NOT_CONFIGURED.
 * Anything other than INSIDE is a rejection.
 *
 * Rules, in order:
 *  1. The branch must have a saved location (otherwise nobody can be checked, so it is refused, never waved through).
 *  2. The reading must be a real coordinate.
 *  3. The accuracy must be known and no worse than `maxAccuracyMeters`: a vague fix cannot prove presence.
 *  4. The distance to the branch centre must be within the branch radius.
 */
function evaluateGeofence({ branch, lat, lng, accuracy }, { maxAccuracyMeters = DEFAULT_MAX_ACCURACY_M } = {}) {
  const center = getBranchCenter(branch);
  const radiusMeters = getBranchRadius(branch);
  const base = { radiusMeters, accuracyMeters: isNum(accuracy) ? Math.round(accuracy) : null, distanceMeters: null };

  if (!center) {
    return {
      ...base,
      allowed: false,
      code: "BRANCH_NOT_CONFIGURED",
      message: "This branch's location has not been set up yet. Ask your admin to set it in Branch Management.",
    };
  }
  if (lat === undefined || lat === null || lng === undefined || lng === null) {
    return { ...base, allowed: false, code: "NO_LOCATION", message: "Your location was not shared. Allow location access and try again." };
  }
  if (!isValidCoordinate(lat, lng)) {
    return { ...base, allowed: false, code: "BAD_LOCATION", message: "The location your phone sent is not valid. Turn location on and try again." };
  }
  if (!isNum(accuracy) || accuracy < 0) {
    return { ...base, allowed: false, code: "BAD_LOCATION", message: "Your phone did not say how accurate its location is. Turn on GPS (high accuracy) and try again." };
  }

  const distance = Math.round(distanceMeters(lat, lng, center.lat, center.lng));
  const withDistance = { ...base, distanceMeters: distance };

  if (accuracy > maxAccuracyMeters) {
    return {
      ...withDistance,
      allowed: false,
      code: "LOW_ACCURACY",
      message: `Your location is not precise enough (about ${Math.round(accuracy)} m). Step outside or near a window, turn on GPS, and try again.`,
    };
  }
  if (distance > radiusMeters) {
    return {
      ...withDistance,
      allowed: false,
      code: "OUTSIDE",
      message: `You are about ${distance} m from the branch. Attendance can only be marked within ${radiusMeters} m of it.`,
    };
  }
  return { ...withDistance, allowed: true, code: "INSIDE", message: "You are at the branch." };
}

module.exports = {
  DEFAULT_RADIUS_M,
  MIN_RADIUS_M,
  MAX_RADIUS_M,
  DEFAULT_MAX_ACCURACY_M,
  isValidCoordinate,
  distanceMeters,
  getBranchCenter,
  getBranchRadius,
  evaluateGeofence,
};
