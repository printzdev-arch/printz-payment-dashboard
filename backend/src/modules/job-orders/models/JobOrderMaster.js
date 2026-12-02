const mongoose = require("mongoose");

const jobOrderMasterSchema = new mongoose.Schema(
  {
    category: {
      type: String,
      enum: ["FLEX", "DIGITAL", "OFFSET", "GENERAL"],
      required: true,
      index: true,
    },
    legacyId: {
      type: String,
      default: null,
      trim: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    mediaName: {
      type: String,
      default: "",
      trim: true,
    },
    subCategory: {
      type: String,
      default: "",
      trim: true,
    },
    size: {
      type: String,
      default: "",
      trim: true,
    },
    quantity: {
      type: Number,
      default: 1,
      min: 0,
    },
    itemCode: {
      type: String,
      default: "",
      trim: true,
    },
    hsnCode: {
      type: String,
      default: "0",
      trim: true,
    },
    saleRate: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    costRate: {
      type: Number,
      default: 0,
      min: 0,
    },
    unit: {
      type: String,
      default: "Nos",
      trim: true,
    },
    includingTax: {
      type: Boolean,
      default: false,
    },
    taxLabel: {
      type: String,
      default: "GST-18",
      trim: true,
    },
    taxPercent: {
      type: Number,
      default: 18,
      min: 0,
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  {
    timestamps: true,
    collection: "jobcard_masters",
  }
);

jobOrderMasterSchema.index({ category: 1, name: 1 });
jobOrderMasterSchema.index({ category: 1, subCategory: 1 });

module.exports =
  mongoose.models.JobOrderMaster ||
  mongoose.model("JobOrderMaster", jobOrderMasterSchema);
