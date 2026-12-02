const mongoose = require("mongoose");

const jobCardMasterSchema = new mongoose.Schema(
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
      max: 100,
    },
    availableStock: {
      type: Number,
      default: 0,
    },
    rollWidth: { type: Number, default: null },
    rollLength: { type: Number, default: null },
    rollWidthUnit: { type: String, default: "" },
    rollLengthUnit: { type: String, default: "" },
    sheetSize: { type: String, default: "" },
    sheetUnit: { type: String, default: "" },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
  },
  {
    timestamps: true,
    collection: "jobcard_masters",
  }
);

jobCardMasterSchema.index({ category: 1, name: 1, mediaName: 1, size: 1 });

module.exports = mongoose.model("JobCardMaster", jobCardMasterSchema);
