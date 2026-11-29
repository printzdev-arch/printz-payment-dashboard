const mongoose = require("mongoose");
const Branch = require("../models/Branch");
const ApiError = require("../../../utils/errors/ApiError");
const { softDeleteBranch } = require("../../../utils/softDelete/branchCascade");
const { isValidCoordinate, MIN_RADIUS_M, MAX_RADIUS_M } = require("../../../utils/helpers/geo.util");

class BranchService {
  /**
   * Validate the manufacturing unit a retail branch is linked to (sale order flow).
   * Returns an ObjectId, or null to clear the link.
   */
  async resolveManufacturingUnitId(value, ownId = null) {
    if (value === null || value === "") return null;
    if (!mongoose.Types.ObjectId.isValid(value)) {
      throw ApiError.badRequest("manufacturingUnitId must be a valid branch ID.");
    }
    if (ownId && String(value) === String(ownId)) {
      throw ApiError.badRequest("A branch cannot be its own manufacturing unit.");
    }
    const unit = await Branch.findById(value).select("branchType").lean();
    if (!unit) throw ApiError.badRequest("The selected manufacturing unit does not exist.");
    if (String(unit.branchType || "").toLowerCase() !== "manufacturing") {
      throw ApiError.badRequest("The selected branch is not a manufacturing unit (branchType must be 'manufacturing').");
    }
    return new mongoose.Types.ObjectId(value);
  }

  /**
   * Reads the geofence fields of a request. Returns only the fields that were sent.
   * geo may be { lat, lng } to set it, or null / { lat: null, lng: null } to clear it.
   */
  resolveGeofence(data = {}) {
    const out = {};
    if (data.geo !== undefined) {
      const loc = data.geo;
      const blank = (v) => v === null || v === undefined || v === "";
      if (loc === null || (blank(loc.lat) && blank(loc.lng))) {
        out["geo.lat"] = null;
        out["geo.lng"] = null;
      } else {
        const lat = Number(loc.lat);
        const lng = Number(loc.lng);
        if (!isValidCoordinate(lat, lng)) {
          throw ApiError.badRequest("Branch location must be a valid latitude (-90 to 90) and longitude (-180 to 180).");
        }
        out["geo.lat"] = lat;
        out["geo.lng"] = lng;
      }
    }
    if (data.geofenceRadiusMeters !== undefined && data.geofenceRadiusMeters !== null && data.geofenceRadiusMeters !== "") {
      const r = Number(data.geofenceRadiusMeters);
      if (!Number.isFinite(r) || r < MIN_RADIUS_M || r > MAX_RADIUS_M) {
        throw ApiError.badRequest(`Geofence radius must be between ${MIN_RADIUS_M} and ${MAX_RADIUS_M} metres.`);
      }
      out.geofenceRadiusMeters = Math.round(r);
    }
    return out;
  }

  async getAllBranches(filters = {}) {
    return Branch.find(filters).sort({ name: 1 });
  }

  async getBranchById(id) {
    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      throw ApiError.badRequest("Invalid branch ID format.");
    }
    const branch = await Branch.findById(id);
    if (!branch) {
      throw ApiError.notFound("Branch not found.");
    }
    return branch;
  }

  async createBranch(branchData = {}) {
    const name = branchData?.name;
    const code = branchData?.code;

    if (!name || typeof name !== "string" || !name.trim()) {
      throw ApiError.badRequest("Branch name is required.");
    }

    if (!code || typeof code !== "string" || !code.trim()) {
      throw ApiError.badRequest("Branch code is required.");
    }

    const trimmedName = name.trim();
    const trimmedCode = code.trim().toUpperCase();

    // Check duplicate code first
    const existingByCode = await Branch.findOne({
      code: new RegExp(`^${trimmedCode}$`, "i"),
    });
    if (existingByCode) {
      throw ApiError.conflict(`Branch code '${trimmedCode}' already exists.`);
    }

    // Check duplicate name
    const existingByName = await Branch.findOne({
      name: new RegExp(`^${trimmedName}$`, "i"),
    });
    if (existingByName) {
      throw ApiError.conflict(`Branch name '${trimmedName}' already exists.`);
    }

    const newBranch = new Branch({
      name: trimmedName,
      code: trimmedCode,
      address: typeof branchData.address === "string" ? branchData.address.trim() : "",
      phone: typeof branchData.phone === "string" ? branchData.phone.trim() : "",
      branchType: typeof branchData.branchType === "string" ? branchData.branchType.trim() : "retail",
      manufacturingUnitId:
        branchData.manufacturingUnitId !== undefined
          ? await this.resolveManufacturingUnitId(branchData.manufacturingUnitId)
          : null,
    });

    const geofence = this.resolveGeofence(branchData);
    if ("geo.lat" in geofence) newBranch.geo = { lat: geofence["geo.lat"], lng: geofence["geo.lng"] };
    if (geofence.geofenceRadiusMeters !== undefined) newBranch.geofenceRadiusMeters = geofence.geofenceRadiusMeters;

    await newBranch.save();
    return newBranch;
  }

  async updateBranch(id, branchData = {}) {
    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      throw ApiError.badRequest("Invalid branch ID format.");
    }

    const existingBranch = await Branch.findById(id);
    if (!existingBranch) {
      throw ApiError.notFound("Branch not found.");
    }

    const updates = {};

    // Validate and check code uniqueness if code is updated
    if (branchData.code !== undefined && typeof branchData.code === "string" && branchData.code.trim()) {
      const trimmedCode = branchData.code.trim().toUpperCase();
      if (trimmedCode !== existingBranch.code) {
        const duplicateCodeBranch = await Branch.findOne({
          _id: { $ne: new mongoose.Types.ObjectId(id) },
          code: new RegExp(`^${trimmedCode}$`, "i"),
        });
        if (duplicateCodeBranch) {
          throw ApiError.conflict(`Branch code '${trimmedCode}' already exists.`);
        }
      }
      updates.code = trimmedCode;
    }

    // Validate and check name uniqueness if name is updated
    if (branchData.name !== undefined && typeof branchData.name === "string" && branchData.name.trim()) {
      const trimmedName = branchData.name.trim();
      if (trimmedName.toLowerCase() !== (existingBranch.name || "").toLowerCase()) {
        const duplicateNameBranch = await Branch.findOne({
          _id: { $ne: new mongoose.Types.ObjectId(id) },
          name: new RegExp(`^${trimmedName}$`, "i"),
        });
        if (duplicateNameBranch) {
          throw ApiError.conflict(`Branch name '${trimmedName}' already exists.`);
        }
      }
      updates.name = trimmedName;
    }

    if (branchData.address !== undefined) {
      updates.address = typeof branchData.address === "string" ? branchData.address.trim() : "";
    }

    if (branchData.phone !== undefined) {
      updates.phone = typeof branchData.phone === "string" ? branchData.phone.trim() : "";
    }

    if (branchData.branchType !== undefined) {
      updates.branchType = typeof branchData.branchType === "string" ? branchData.branchType.trim() : "retail";
    }

    if (branchData.manufacturingUnitId !== undefined) {
      updates.manufacturingUnitId = await this.resolveManufacturingUnitId(branchData.manufacturingUnitId, id);
    }

    Object.assign(updates, this.resolveGeofence(branchData));

    return Branch.findByIdAndUpdate(id, { $set: updates }, { new: true, runValidators: true });
  }

  /**
   * Admin only (the route enforces it). The branch and all its records are soft-deleted: they get isDeleted = true,
   * stay in the database, and disappear from every screen and API (see utils/softDelete).
   */
  async deleteBranch(id, actor = {}) {
    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      throw ApiError.badRequest("Invalid branch ID format.");
    }
    const result = await softDeleteBranch(id, actor);
    return { _id: id, message: "Branch deleted successfully", ...result };
  }
}

const branchService = new BranchService();

// A changed branch must not be served from the short-lived lookup cache (utils/helpers/branchLookup.js)
const { clearBranchLookupCache } = require("../../../utils/helpers/branchLookup");
for (const name of ["createBranch", "updateBranch", "deleteBranch"]) {
  const original = branchService[name].bind(branchService);
  branchService[name] = async (...args) => {
    try {
      return await original(...args);
    } finally {
      clearBranchLookupCache();
    }
  };
}

module.exports = branchService;
