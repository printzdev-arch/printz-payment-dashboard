const mongoose = require("mongoose");

const jobItemSchema = new mongoose.Schema(
  {
    jobOrderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "JobOrder",
      index: true,
    },
    lineNo: { type: Number, default: 1 },
    itemType: { type: String, default: "PRINT" },
    itemId: { type: mongoose.Schema.Types.Mixed, default: null },
    itemName: { type: String, required: true },
    description: { type: String, default: "" },
    quantity: { type: Number, required: true, default: 1 },
    unit: { type: String, default: "PCS" },
    unitRate: { type: Number, default: 0 },
    unitPrice: { type: Number, default: 0 },
    taxRate: { type: Number, default: 0 },
    amount: { type: Number, default: 0 },
    totalPrice: { type: Number, default: 0 },
    jobItemId: { type: String, default: null },
    productType: { type: String, default: "" },
    mediaType: { type: String, default: "" },
    particular: { type: String, default: "" },
    hsnSac: { type: String, default: "0" },
    widthValue: { type: Number, default: 0 },
    widthUnit: { type: String, default: "inch" },
    heightValue: { type: Number, default: 0 },
    heightUnit: { type: String, default: "inch" },
    widthFeet: { type: Number, default: 0 },
    heightFeet: { type: Number, default: 0 },
    areaFeet: { type: Number, default: 0 },
    sheetQty: { type: Number, default: 0 },
    designCharge: { type: Number, default: 0 },
    otherCharge: { type: Number, default: 0 },
    includingTax: { type: Boolean, default: false },
    taxLabel: { type: String, default: "GST-18" },
    taxPercent: { type: Number, default: 18 },
    taxAmount: { type: Number, default: 0 },
    finishingServices: { type: [String], default: [] },
    needsProduction: { type: Boolean, default: true },
    sides: { type: String, default: "SINGLE" },
    printingSide: { type: String, default: "SINGLE" },
    productionQty: { type: Number, default: 0 },
    approvedSample: {
      fileUrl: { type: String, default: null },
      thumbnailUrl: { type: String, default: null },
      comments: { type: String, default: "" },
      approvedAt: { type: Date, default: null },
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

jobItemSchema.index({ jobOrderId: 1, lineNo: 1 });


jobItemSchema.statics.findByJobOrderId = async function (jobOrderId) {
  return this.find({ jobOrderId }).sort({ lineNo: 1 });
};

jobItemSchema.statics.update = async function (id, updateData) {
  return this.findByIdAndUpdate(id, { $set: updateData }, { new: true });
};

const JobItem = mongoose.models.JobItem || mongoose.model("JobItem", jobItemSchema, "jobItems");

module.exports = JobItem;
module.exports.JobItem = JobItem;
if (typeof jobItemSchema !== "undefined" && typeof JobItem !== "undefined" && jobItemSchema.statics) {
  Object.assign(JobItem, jobItemSchema.statics);
}

module.exports.jobItemSchema = jobItemSchema;
