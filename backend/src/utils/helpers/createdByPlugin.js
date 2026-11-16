const mongoose = require("mongoose");
const { currentActor } = require("./requestContext");

/**
 * Every new record remembers who created it.
 *   createdBy      the creator's EMPLOYEE id (admin / super admin logins have no employee record, so their login id)
 *   createdByModel "Employee" or "User", so populate("createdBy") finds the right record
 *
 * Registered once for all models. It is set when a document is first saved (save, insertMany and upserts) and
 * always reflects the signed-in person, whatever the service passed in. Records made by background jobs or
 * scripts, where nobody is signed in, are left as they are. A schema can opt out with { createdByTracking: false }.
 */
function createdByPlugin(schema) {
  if (schema.options.createdByTracking === false) return;

  if (!schema.path("createdBy")) {
    schema.add({ createdBy: { type: mongoose.Schema.Types.Mixed, ref: "User", default: null } });
  }
  if (!schema.path("createdByModel")) {
    schema.add({ createdByModel: { type: String, enum: ["Employee", "User"], default: null } });
  }
  // populate("createdBy") reads from the collection the creator belongs to (older records have none: those are logins)
  schema.path("createdBy").options.ref = function (doc) {
    return (doc && doc.createdByModel) || "User";
  };

  // An ObjectId field cannot hold a non-ObjectId id (older logins can have string ids)
  const usable = (id) => {
    if (!id) return false;
    const p = schema.path("createdBy");
    return p && p.instance === "ObjectId" ? mongoose.isValidObjectId(id) : true;
  };
  const stamp = (doc) => {
    const actor = currentActor();
    if (!doc || !actor || !usable(actor.id)) return;
    if (typeof doc.set === "function") {
      doc.set("createdBy", actor.id);
      doc.set("createdByModel", actor.model);
    } else {
      doc.createdBy = actor.id;
      doc.createdByModel = actor.model;
    }
  };

  schema.pre("validate", function (next) {
    if (this.isNew) stamp(this);
    next();
  });

  schema.pre("insertMany", function (next, docs) {
    if (Array.isArray(docs)) docs.forEach(stamp);
    next();
  });

  // Upserts that create a record
  const onUpsert = function (next) {
    const actor = currentActor();
    if (this.getOptions().upsert && actor && usable(actor.id)) {
      const update = this.getUpdate() || {};
      if (!Array.isArray(update)) {
        this.setUpdate({ ...update, $setOnInsert: { createdBy: actor.id, createdByModel: actor.model, ...(update.$setOnInsert || {}) } });
      }
    }
    next();
  };
  schema.pre("findOneAndUpdate", onUpsert);
  schema.pre("updateOne", onUpsert);
}

mongoose.plugin(createdByPlugin, { applyPluginsToChildSchemas: false });

module.exports = createdByPlugin;
