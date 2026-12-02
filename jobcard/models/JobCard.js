const mongoose = require("mongoose");

const jobCardLineItemSchema = new mongoose.Schema(
  {
    itemType: {
      type: String,
      enum: ["FLEX", "DIGITAL", "OFFSET", "GENERAL", "OTHER"],
      required: true,
    },
    masterId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "JobCardMaster",
      default: null,
    },
    description: { type: String, default: "", trim: true },
    particular: { type: String, default: "", trim: true },
    mediaType: { type: String, default: "", trim: true },
    size: { type: String, default: "", trim: true },
    side: { type: String, default: "", trim: true },
    hsnSac: { type: String, default: "0", trim: true },

    // Flex dimension fields
    widthValue: { type: Number, default: 0 },
    widthUnit: { type: String, default: "inch" },
    heightValue: { type: Number, default: 0 },
    heightUnit: { type: String, default: "inch" },
    widthFeet: { type: Number, default: 0 },
    heightFeet: { type: Number, default: 0 },
    areaFeet: { type: Number, default: 0 },

    // Quantity & rate fields
    qty: { type: Number, required: true, default: 1, min: 0 },
    sheetQty: { type: Number, default: 0 },
    rate: { type: Number, required: true, default: 0, min: 0 },
    unit: { type: String, default: "Nos", trim: true },

    // Charges & discounts
    jobType: { type: String, default: "Print Only", trim: true },
    designCharge: { type: Number, default: 0, min: 0 },
    otherCharge: { type: Number, default: 0, min: 0 },
    discount: { type: Number, default: 0, min: 0 },
    finishingServices: { type: [String], default: [] },

    // Tax & totals
    includingTax: { type: Boolean, default: false },
    taxLabel: { type: String, default: "GST-18", trim: true },
    taxPercent: { type: Number, default: 18, min: 0 },
    amount: { type: Number, required: true, default: 0 },
    taxAmount: { type: Number, required: true, default: 0 },
    total: { type: Number, required: true, default: 0 },
  },
  { _id: true }
);

const jobCardSchema = new mongoose.Schema(
  {
    orderNo: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    jobNo: {
      type: String,
      trim: true,
      index: true,
    },
    jobType: {
      type: String,
      enum: ["PRINT_ONLY", "DESIGN_ONLY", "PRINT_AND_DESIGN"],
      default: "PRINT_ONLY",
      index: true,
    },
    currentStage: {
      type: String,
      default: "ESTIMATION",
      index: true,
    },
    orderDateStr: {
      type: String,
      required: true,
      index: true,
    },
    orderDate: {
      type: Date,
      required: true,
      default: Date.now,
      index: true,
    },
    branchId: {
      type: mongoose.Schema.Types.Mixed,
      ref: "Branch",
      default: null,
      index: true,
    },
    customerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Customer",
      default: null,
      index: true,
    },
    branchName: { type: String, default: "", trim: true },
    customerSnapshot: {
      name: { type: String, required: true, trim: true },
      mobile: { type: String, default: "", trim: true },
      email: { type: String, default: "", trim: true },
      gstin: { type: String, default: "", trim: true },
      address: { type: String, default: "", trim: true },
    },
    customerName: { type: String, default: "", trim: true },
    customerPhone: { type: String, default: "", trim: true },
    customerEmail: { type: String, default: "", trim: true },
    items: {
      type: [jobCardLineItemSchema],
      default: [],
    },
    subtotal: { type: Number, required: true, default: 0, min: 0 },
    discountAmount: { type: Number, default: 0, min: 0 },
    discountPercent: { type: Number, default: 0, min: 0 },
    urgentCharge: { type: Number, default: 0, min: 0 },
    taxRate: { type: Number, default: 0, min: 0 },
    taxAmount: { type: Number, required: true, default: 0, min: 0 },
    grandTotal: { type: Number, required: true, default: 0, min: 0 },
    estimatedPrice: { type: Number, default: 0, min: 0 },
    totalAmount: { type: Number, default: 0, min: 0 },
    approvedPricing: { type: mongoose.Schema.Types.Mixed, default: null },
    paymentMode: {
      type: String,
      enum: ["CASH", "UPI", "CARD", "BANK", "CREDIT", "SPLIT"],
      default: "CASH",
    },
    paymentStatus: {
      type: String,
      enum: ["PAID", "PARTIAL", "UNPAID", "CREDIT"],
      default: "PAID",
      index: true,
    },
    amountPaid: { type: Number, default: 0, min: 0 },
    balanceDue: { type: Number, default: 0, min: 0 },
    splitPayments: {
      type: [
        {
          mode: { type: String, enum: ["CASH", "UPI", "CARD", "BANK", "CREDIT"] },
          amount: { type: Number, default: 0 },
        },
      ],
      default: [],
    },
    remarks: { type: String, default: "", trim: true },
    priority: { type: String, enum: ["NORMAL", "URGENT", "HIGH", "LOW"], default: "NORMAL" },
    deliveryType: { type: String, enum: ["PICKUP", "DELIVERY"], default: "PICKUP" },
    deliveryMethod: { type: String, default: "" },
    deliverByDate: { type: Date, default: null },
    dueDate: { type: Date, default: null },
    completionDate: { type: Date, default: null },
    stage: { type: String, default: "" },
    estimationStatus: { type: String, default: "PENDING" },
    designStatus: { type: String, default: "UNASSIGNED" },
    designerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    designerName: { type: String, default: "" },
    assignedAt: { type: Date, default: null },
    designProofUrl: { type: String, default: "" },
    designRejectionReason: { type: String, default: "" },
    isRevisionStarted: { type: Boolean, default: false },
    revisionStartedAt: { type: Date, default: null },
    rejectedSampleUrl: { type: String, default: "" },
    sampleRejectedAt: { type: Date, default: null },
    invoiceNo: { type: String, default: "" },
    invoiceId: { type: mongoose.Schema.Types.ObjectId, ref: "Invoice", default: null },
    paidAmount: { type: Number, default: 0 },
    isLocked: { type: Boolean, default: false },
    closedAt: { type: Date, default: null },
    closedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    closureStatus: { type: String, default: "" },
    closureRemarks: { type: String, default: "" },
    specialInstructions: { type: String, default: "" },
    notes: { type: String, default: "" },
    status: {
      type: String,
      default: "ACTIVE",
      index: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    createdByName: {
      type: String,
      default: "",
      trim: true,
    },
    isDeleted: {
      type: Boolean,
      default: false,
      index: true,
    },
    deletedAt: {
      type: Date,
      default: null,
    },
    deletedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  {
    timestamps: true,
    collection: "jobcards",
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

jobCardSchema.index({ branchId: 1, orderDate: -1 });
jobCardSchema.index({ "customerSnapshot.name": 1, "customerSnapshot.mobile": 1 });

// Virtuals for hydrated Mongoose documents (legacy JobOrder compatibility)
jobCardSchema.virtual("title").get(function () {
  const it = this.items?.[0];
  return it?.particular || it?.mediaType || it?.description || it?.itemType || "Print Job Order";
});
jobCardSchema.virtual("productName").get(function () {
  return this.title;
});
jobCardSchema.virtual("quantity").get(function () {
  const sum = (this.items || []).reduce((s, it) => s + Number(it.qty ?? it.quantity ?? 0), 0);
  return sum > 0 ? sum : 1;
});
jobCardSchema.virtual("advancePaid").get(function () {
  return Number(this.amountPaid || 0);
});
jobCardSchema.virtual("discountTotal").get(function () {
  return Number(this.discountAmount || 0);
});
jobCardSchema.virtual("specs").get(function () {
  return {
    quantity: this.quantity,
    jobType: this.jobType || "PRINT_ONLY",
    productName: this.productName,
  };
});

function normalizeLeanJobCard(doc) {
  if (!doc || typeof doc !== "object" || typeof doc.toObject === "function") return;
  if (Array.isArray(doc.items)) {
    for (const it of doc.items) {
      if (!it || typeof it !== "object") continue;
      if (!it.itemName) it.itemName = it.particular || it.mediaType || it.description || it.itemType || "Print Item";
      if (it.quantity === undefined) it.quantity = Number(it.qty ?? 1);
      if (it.unitPrice === undefined) {
        const q = Math.max(1, Number(it.quantity || 1));
        const amt = Number(it.amount || 0);
        it.unitPrice = amt > 0 ? Math.round((amt / q) * 10000) / 10000 : Number(it.rate || 0);
      }
      if (it.unitRate === undefined) it.unitRate = it.unitPrice;
      if (it.taxRate === undefined) it.taxRate = Number(it.taxPercent ?? 0);
    }
  }
  if (!doc.jobNo && doc.orderNo) doc.jobNo = doc.orderNo;
  if (!doc.stage && doc.currentStage) doc.stage = doc.currentStage;
  if (!doc.dueDate && doc.deliverByDate) doc.dueDate = doc.deliverByDate;
  if (!doc.deliveryMethod && doc.deliveryType) doc.deliveryMethod = doc.deliveryType;
  if (!doc.title) {
    const first = doc.items?.[0];
    doc.title = first?.itemName || first?.particular || first?.mediaType || first?.description || first?.itemType || "Print Job Order";
  }
  if (!doc.productName) doc.productName = doc.title;
  if (doc.quantity === undefined) {
    const sum = (doc.items || []).reduce((s, it) => s + Number(it.qty ?? it.quantity ?? 0), 0);
    doc.quantity = sum > 0 ? sum : 1;
  }
  if (!doc.customerName && doc.customerSnapshot?.name) doc.customerName = doc.customerSnapshot.name;
  if (!doc.customerPhone && doc.customerSnapshot?.mobile) doc.customerPhone = doc.customerSnapshot.mobile;
  if (!doc.customerEmail && doc.customerSnapshot?.email) doc.customerEmail = doc.customerSnapshot.email;
  if (doc.estimatedPrice === undefined || doc.estimatedPrice === 0) doc.estimatedPrice = Number(doc.grandTotal || 0);
  if (doc.totalAmount === undefined || doc.totalAmount === 0) doc.totalAmount = Number(doc.grandTotal || 0);
  if (doc.advancePaid === undefined) doc.advancePaid = Number(doc.amountPaid || 0);
  if (doc.discountTotal === undefined) doc.discountTotal = Number(doc.discountAmount || 0);
  if (!doc.specs) {
    doc.specs = {
      quantity: doc.quantity,
      jobType: doc.jobType || "PRINT_ONLY",
      productName: doc.productName,
    };
  }
}

// Auto-exclude soft-deleted JobCards across all find/count queries unless explicitly queried
function excludeSoftDeleted(next) {
  const filter = this.getFilter ? this.getFilter() : {};
  if (filter && filter.isDeleted === undefined) {
    this.where({ isDeleted: { $ne: true } });
  }
  if (typeof next === "function") next();
}

jobCardSchema.pre(/^find/, excludeSoftDeleted);
jobCardSchema.pre("countDocuments", excludeSoftDeleted);

jobCardSchema.post(/^find/, function (res) {
  if (!res) return;
  if (Array.isArray(res)) {
    res.forEach(normalizeLeanJobCard);
  } else {
    normalizeLeanJobCard(res);
  }
});

const JobCard = mongoose.model("JobCard", jobCardSchema, "jobOrders");
if (!mongoose.models.JobOrder) {
  mongoose.model("JobOrder", jobCardSchema, "jobOrders");
}

module.exports = JobCard;
