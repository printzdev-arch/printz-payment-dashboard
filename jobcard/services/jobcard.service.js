const JobCard = require("../models/JobCard");
const JobCardMaster = require("../models/JobCardMaster");
const Estimate = require("../../estimates/models/Estimate");
const Branch = require("../../branches/models/Branch");
const Customer = require("../../customers/models/Customer");
const NumberSequence = require("../../number-sequences/models/NumberSequence");
const { incrementAndGet } = require("../../../utils/helpers/sequence.helper");

const round2 = (val) => Math.round((Number(val || 0) + Number.EPSILON) * 100) / 100;

const UNIT_TO_FEET = {
  inch: 1 / 12,
  in: 1 / 12,
  feet: 1,
  ft: 1,
  cm: 1 / 30.48,
  mm: 1 / 304.8,
  meter: 3.28084,
  m: 3.28084,
};

function toFeet(value, unit = "inch") {
  const num = Number(value || 0);
  if (!Number.isFinite(num) || num <= 0) return 0;
  const factor = UNIT_TO_FEET[String(unit || "inch").toLowerCase()] ?? 1 / 12;
  return round2(num * factor);
}

function parseTaxPercent(taxLabel, fallback = 18) {
  if (taxLabel === undefined || taxLabel === null || taxLabel === "") return Number(fallback) || 0;
  const match = String(taxLabel).match(/(\d+(?:\.\d+)?)/);
  return match ? Number(match[1]) : Number(fallback) || 0;
}

function getTodayDateStr(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}${m}${d}`;
}

function calculateLineItem(rawItem = {}) {
  const itemType = String(rawItem.itemType || "FLEX").toUpperCase();
  const qty = Math.max(0, Number(rawItem.qty ?? 1));
  const rate = Math.max(0, Number(rawItem.rate ?? 0));
  const designCharge = Math.max(0, Number(rawItem.designCharge ?? 0));
  const otherCharge = Math.max(0, Number(rawItem.otherCharge ?? 0));
  const discount = Math.max(0, Number(rawItem.discount ?? 0));
  const includingTax = Boolean(rawItem.includingTax);
  const taxLabel = rawItem.taxLabel || "GST-18";
  const taxPercent =
    rawItem.taxPercent !== undefined && rawItem.taxPercent !== null
      ? Math.max(0, Number(rawItem.taxPercent))
      : parseTaxPercent(taxLabel, 18);

  let widthValue = Math.max(0, Number(rawItem.widthValue ?? 0));
  let heightValue = Math.max(0, Number(rawItem.heightValue ?? 0));
  const widthUnit = rawItem.widthUnit || "inch";
  const heightUnit = rawItem.heightUnit || "inch";
  let widthFeet = 0;
  let heightFeet = 0;
  let areaFeet = 0;
  let baseAmount = 0;

  if (itemType === "FLEX") {
    widthFeet = toFeet(widthValue, widthUnit);
    heightFeet = toFeet(heightValue, heightUnit);
    areaFeet = round2(widthFeet * heightFeet * qty);
    baseAmount = round2(areaFeet * rate);
  } else if (itemType === "OFFSET") {
    // Offset uses slab/job amount (`rate`) + design/other charges
    baseAmount = round2(rate);
  } else {
    // DIGITAL, GENERAL, OTHER
    baseAmount = round2(qty * rate);
  }

  const extraCharges = round2(designCharge + otherCharge);

  const grossLine = Math.max(0, round2(baseAmount + extraCharges - discount));

  let amount = 0;
  let taxAmount = 0;
  let total = 0;

  if (includingTax && taxPercent > 0) {
    amount = round2(grossLine / (1 + taxPercent / 100));
    taxAmount = round2(grossLine - amount);
    total = round2(grossLine);
  } else {
    amount = round2(grossLine);
    taxAmount = round2(amount * (taxPercent / 100));
    total = round2(amount + taxAmount);
  }

  return {
    itemType,
    masterId: rawItem.masterId || null,
    description: String(rawItem.description || "").trim(),
    particular: String(rawItem.particular || "").trim(),
    mediaType: String(rawItem.mediaType || "").trim(),
    size: String(rawItem.size || "").trim(),
    side: String(rawItem.side || "").trim(),
    hsnSac: String(rawItem.hsnSac || "0").trim(),
    widthValue,
    widthUnit,
    heightValue,
    heightUnit,
    widthFeet,
    heightFeet,
    areaFeet,
    qty,
    sheetQty: Math.max(0, Number(rawItem.sheetQty ?? 0)),
    rate,
    unit: String(rawItem.unit || (itemType === "FLEX" ? "Sq.Ft" : "Nos")).trim(),
    jobType: String(rawItem.jobType || "Print Only").trim(),
    designCharge,
    otherCharge,
    discount,
    finishingServices: Array.isArray(rawItem.finishingServices) ? rawItem.finishingServices : [],
    includingTax,
    taxLabel,
    taxPercent,
    amount,
    taxAmount,
    total,
  };
}

function calculateJobCardTotals(items = [], billDiscount = 0, urgentCharge = 0) {
  const computedItems = (items || []).map(calculateLineItem);
  const subtotal = round2(computedItems.reduce((sum, it) => sum + it.amount, 0));
  const rawTax = round2(computedItems.reduce((sum, it) => sum + it.taxAmount, 0));
  const discountAmount = Math.min(subtotal, Math.max(0, round2(billDiscount)));
  const urgentAmt = Math.max(0, round2(urgentCharge));

  let taxAmount = rawTax;
  if (subtotal > 0 && discountAmount > 0) {
    const ratio = (subtotal - discountAmount) / subtotal;
    taxAmount = round2(rawTax * ratio);
  }

  const grandTotal = Math.max(0, round2(subtotal - discountAmount + taxAmount + urgentAmt));

  return {
    items: computedItems,
    subtotal,
    discountAmount,
    urgentCharge: urgentAmt,
    taxAmount,
    grandTotal,
  };
}

function deriveJobType(items = []) {
  const types = (items || []).map((it) => String(it.jobType || "Print Only").toLowerCase());
  const hasBoth = types.some((t) => t.includes("print") && t.includes("design"));
  if (hasBoth) return "PRINT_AND_DESIGN";
  const hasPrint = types.some((t) => t.includes("print"));
  const hasDesign = types.some((t) => t.includes("design"));
  if (hasPrint && hasDesign) return "PRINT_AND_DESIGN";
  if (hasDesign) return "DESIGN_ONLY";
  return "PRINT_ONLY";
}

class JobCardService {
  async previewNextOrderNo() {
    const todayStr = getTodayDateStr();
    const seqDoc = await NumberSequence.findOne({
      sequenceKey: "JOBCARD",
      branchId: null,
      period: todayStr,
    }).lean();
    let nextSeq = (seqDoc?.lastValue || 0) + 1;
    let orderNo = `JOB-${todayStr}-${String(nextSeq).padStart(3, "0")}`;
    while (await JobCard.exists({ orderNo })) {
      nextSeq += 1;
      orderNo = `JOB-${todayStr}-${String(nextSeq).padStart(3, "0")}`;
    }
    return {
      orderDateStr: todayStr,
      orderNo,
    };
  }

  async generateOrderNo() {
    const todayStr = getTodayDateStr();
    let seq = await incrementAndGet("JOBCARD", null, todayStr);
    let orderNo = `JOB-${todayStr}-${String(seq).padStart(3, "0")}`;
    while (await JobCard.exists({ orderNo })) {
      seq = await incrementAndGet("JOBCARD", null, todayStr);
      orderNo = `JOB-${todayStr}-${String(seq).padStart(3, "0")}`;
    }
    return {
      orderDateStr: todayStr,
      orderNo,
    };
  }

  async listMasters(query = {}) {
    const filter = { isActive: true };
    if (query.category && query.category !== "ALL") {
      filter.category = String(query.category).toUpperCase();
    }
    if (query.search) {
      const rx = new RegExp(String(query.search).trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      filter.$or = [{ name: rx }, { mediaName: rx }, { subCategory: rx }, { itemCode: rx }, { size: rx }];
    }
    return JobCardMaster.find(filter).sort({ category: 1, name: 1, mediaName: 1, quantity: 1 }).lean();
  }

  async createMaster(payload = {}) {
    const taxLabel = payload.taxLabel || "GST-18";
    const doc = await JobCardMaster.create({
      category: String(payload.category || "FLEX").toUpperCase(),
      legacyId: payload.legacyId || null,
      name: String(payload.name || "").trim(),
      mediaName: String(payload.mediaName || "").trim(),
      subCategory: String(payload.subCategory || "").trim(),
      size: String(payload.size || "").trim(),
      quantity: Number(payload.quantity ?? 1),
      itemCode: String(payload.itemCode || "").trim(),
      hsnCode: String(payload.hsnCode || "0").trim(),
      saleRate: Number(payload.saleRate ?? 0),
      costRate: Number(payload.costRate ?? 0),
      unit: String(payload.unit || (payload.category === "FLEX" ? "Sq.Ft" : "Nos")).trim(),
      includingTax: Boolean(payload.includingTax),
      taxLabel,
      taxPercent: payload.taxPercent !== undefined ? Number(payload.taxPercent) : parseTaxPercent(taxLabel, 18),
      availableStock: Number(payload.availableStock ?? 0),
      isActive: true,
    });
    return doc.toObject();
  }

  async updateMaster(id, payload = {}) {
    const update = { ...payload };
    if (update.category) update.category = String(update.category).toUpperCase();
    if (update.taxLabel && update.taxPercent === undefined) {
      update.taxPercent = parseTaxPercent(update.taxLabel, 18);
    }
    return JobCardMaster.findByIdAndUpdate(id, update, { new: true, runValidators: true }).lean();
  }

  async deleteMaster(id) {
    return JobCardMaster.findByIdAndUpdate(id, { isActive: false }, { new: true }).lean();
  }

  async bulkImportMasters(category, rows = [], replaceExisting = false) {
    const cat = String(category || "").toUpperCase();
    if (!["FLEX", "DIGITAL", "OFFSET", "GENERAL"].includes(cat)) {
      throw new Error("Invalid master category. Must be FLEX, DIGITAL, OFFSET, or GENERAL.");
    }
    if (replaceExisting) {
      await JobCardMaster.deleteMany({ category: cat });
    }
    const docs = (rows || [])
      .filter((r) => r && (r.name || r.mediaName))
      .map((r) => {
        const taxLabel = r.taxLabel || "GST-18";
        return {
          category: cat,
          legacyId: r.legacyId ? String(r.legacyId) : null,
          name: String(r.name || r.mediaName || "").trim(),
          mediaName: String(r.mediaName || "").trim(),
          subCategory: String(r.subCategory || "").trim(),
          size: String(r.size || "").trim(),
          quantity: Number(r.quantity ?? 1) || 1,
          itemCode: String(r.itemCode || "").trim(),
          hsnCode: String(r.hsnCode || "0").trim(),
          saleRate: Number(r.saleRate ?? 0) || 0,
          costRate: Number(r.costRate ?? 0) || 0,
          unit: String(r.unit || (cat === "FLEX" ? "Sq.Ft" : "Nos")).trim(),
          includingTax: Boolean(r.includingTax),
          taxLabel,
          taxPercent: r.taxPercent !== undefined ? Number(r.taxPercent) : parseTaxPercent(taxLabel, 18),
          availableStock: Number(r.availableStock ?? 0) || 0,
          isActive: true,
        };
      });

    if (docs.length === 0) return { insertedCount: 0 };
    const inserted = await JobCardMaster.insertMany(docs, { ordered: false });
    return { insertedCount: inserted.length };
  }

  async createJobCard(payload = {}, user = null) {
    const branchId = payload.branchId || user?.branchId || null;
    if (!branchId) {
      throw new Error("Branch is required. Please select a branch.");
    }
    const { orderNo, orderDateStr } = await this.generateOrderNo(branchId);

    const customer = payload.customerSnapshot || {};
    if (!customer.name || !String(customer.name).trim()) {
      throw new Error("Customer name is required.");
    }
    const mobile = String(customer.mobile || "").trim();
    if (!/^\d{10}$/.test(mobile)) {
      throw new Error("Please enter a valid 10-digit mobile number.");
    }

    let customerId = payload.customerId || null;
    if (!customerId) {
      const existingCustomer = await Customer.findOne({ mobile }).select("_id").lean();
      if (existingCustomer) customerId = existingCustomer._id;
    }

    const urgentCharge = String(payload.priority || "NORMAL").toUpperCase() === "URGENT"
      ? Number(payload.urgentCharge || 0)
      : 0;
    const totals = calculateJobCardTotals(payload.items || [], payload.discountAmount || 0, urgentCharge);
    if (totals.items.length === 0) {
      throw new Error("At least one item is required to create a Job Card.");
    }

    const paymentMode = String(payload.paymentMode || "CASH").toUpperCase();
    const jobType = deriveJobType(totals.items);
    const amountPaid = 0;
    const balanceDue = totals.grandTotal;
    const paymentStatus = "UNPAID";

    const created = await JobCard.create({
      orderNo,
      jobNo: orderNo,
      jobType,
      currentStage: "ESTIMATION",
      orderDateStr,
      orderDate: new Date(),
      branchId,
      customerId: customerId || null,
      customerSnapshot: {
        name: String(customer.name).trim(),
        mobile: String(customer.mobile || "").trim(),
        email: String(customer.email || "").trim(),
        gstin: String(customer.gstin || "").trim(),
        address: String(customer.address || "").trim(),
      },
      customerName: String(customer.name).trim(),
      customerPhone: String(customer.mobile || "").trim(),
      customerEmail: String(customer.email || "").trim(),
      items: totals.items,
      subtotal: totals.subtotal,
      discountAmount: totals.discountAmount,
      urgentCharge: totals.urgentCharge,
      taxAmount: totals.taxAmount,
      grandTotal: totals.grandTotal,
      estimatedPrice: totals.grandTotal,
      totalAmount: totals.grandTotal,
      paymentMode,
      paymentStatus,
      amountPaid,
      balanceDue,
      splitPayments: Array.isArray(payload.splitPayments) ? payload.splitPayments : [],
      remarks: String(payload.remarks || "").trim(),
      priority: String(payload.priority || "NORMAL").toUpperCase(),
      deliveryType: String(payload.deliveryType || "PICKUP").toUpperCase(),
      deliverByDate: payload.deliverByDate ? new Date(payload.deliverByDate) : null,
      status: "ACTIVE",
      createdBy: user?._id || user?.id || null,
      createdByName: user?.name || user?.fullName || "",
    });

    // Auto-push to Estimation if branchId & customerId are linked
    if (branchId && customerId) {
      try {
        await Estimate.create({
          jobOrderId: created._id,
          branchId,
          customerId,
          customerSnapshot: {
            name: String(customer.name).trim(),
            mobile: String(customer.mobile || "").trim(),
            gstin: String(customer.gstin || "").trim(),
            address: String(customer.address || "").trim(),
          },
          title: `Job Card ${orderNo}`,
          status: "DRAFT",
          items: totals.items.map((it, idx) => ({
            lineNo: idx + 1,
            itemName: it.particular || it.mediaType || it.description || it.itemType,
            description: it.description || "",
            quantity: Math.max(1, Number(it.qty || 1)),
            unit: it.unit || "Nos",
            unitRate: Number(it.rate || 0),
            unitPrice: Number(it.rate || 0),
            taxRate: Number(it.taxPercent || 0),
            taxAmount: Number(it.taxAmount || 0),
            amount: Number(it.amount || 0),
            totalPrice: Number(it.total || 0),
            paperSize: it.size || "",
            paperType: it.mediaType || "",
            printingType: it.jobType || it.itemType,
            sides: it.side === "F&B" || it.side === "Both Side" ? "DOUBLE" : "SINGLE",
            finishing: Array.isArray(it.finishingServices) ? it.finishingServices : [],
          })),
          subtotal: totals.subtotal,
          discountAmount: totals.discountAmount,
          taxAmount: totals.taxAmount,
          grandTotal: totals.grandTotal,
        });
      } catch (estErr) {
        console.error("[JobCard -> Estimate] Auto-create failed:", estErr.message);
      }
    }

    return created.toObject();
  }

  async listJobCards(query = {}, user = null) {
    const filter = { isDeleted: { $ne: true } };
    const isAdmin = Boolean(user?.isSuperAdmin) || String(user?.role || "").toUpperCase().includes("ADMIN");
    if (query.branchId) {
      filter.branchId = query.branchId;
    } else if (!isAdmin && user?.branchId) {
      filter.branchId = user.branchId;
    }

    if (query.stage && query.stage !== "ALL") {
      filter.currentStage = String(query.stage).toUpperCase();
    }

    if (query.search) {
      const rx = new RegExp(String(query.search).trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      filter.$or = [
        { orderNo: rx },
        { "customerSnapshot.name": rx },
        { "customerSnapshot.mobile": rx },
        { "items.particular": rx },
        { "items.mediaType": rx },
      ];
    }

    const limit = Math.min(200, Math.max(1, Number(query.limit || 50)));
    const page = Math.max(1, Number(query.page || 1));
    const skip = (page - 1) * limit;

    const [items, total] = await Promise.all([
      JobCard.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      JobCard.countDocuments(filter),
    ]);

    const ids = items.map((j) => j._id);
    const estimates = ids.length
      ? await Estimate.find({ jobOrderId: { $in: ids } })
          .select("jobOrderId status grandTotal advanceAmount approvedAt")
          .lean()
      : [];
    const estMap = new Map(estimates.map((e) => [String(e.jobOrderId), e]));
    const enriched = items.map((j) => this.enrichJobCard(j, estMap.get(String(j._id)) || null));

    return { items: enriched, total, page, limit };
  }

  enrichJobCard(j, est = null) {
    const totalQty = (j.items || []).reduce((sum, it) => sum + Number(it.qty ?? it.quantity ?? 0), 0);
    const mappedItems = (j.items || []).map((it) => ({
      ...it,
      itemName: it.itemName || it.particular || it.mediaType || it.description || it.itemType || "Print Job",
      quantity: Number(it.qty ?? it.quantity ?? 1),
      unitRate: Number(it.rate ?? it.unitRate ?? 0),
      unitPrice: Number(it.rate ?? it.unitPrice ?? 0),
      totalPrice: Number(it.total ?? it.totalPrice ?? 0),
    }));
    const firstIt = mappedItems[0];
    const resolvedJobType = (j.items && j.items.length > 0)
      ? deriveJobType(j.items)
      : (j.jobType || "PRINT_ONLY");
    return {
      ...j,
      id: j._id,
      jobNo: j.jobNo || j.orderNo,
      jobType: resolvedJobType,
      quantity: totalQty,
      items: mappedItems,
      specs: {
        quantity: totalQty,
        unitPrice: firstIt?.unitRate || 0,
        jobType: resolvedJobType,
        productName: firstIt?.itemName || "Print Job",
      },
      estimationStatus: est?.status || (j.currentStage === "ESTIMATION" ? "PENDING" : "APPROVED"),
      estimate: est,
    };
  }

  async getJobCardById(id) {
    const jc = await JobCard.findOne({ _id: id, isDeleted: { $ne: true } }).lean();
    if (!jc) return null;
    const est = await Estimate.findOne({ jobOrderId: jc._id }).sort({ createdAt: -1 }).lean();
    return this.enrichJobCard(jc, est);
  }

  async softDeleteJobCard(id, user = null) {
    const jc = await JobCard.findByIdAndUpdate(
      id,
      {
        $set: {
          isDeleted: true,
          deletedAt: new Date(),
          deletedBy: user?._id || user?.id || null,
        },
      },
      { new: true }
    ).lean();
    return jc;
  }

  async submitEstimateForJobCard(id, payload = {}) {
    const jc = await JobCard.findById(id);
    if (!jc) throw new Error("Job Card not found.");

    let est = await Estimate.findOne({ jobOrderId: jc._id }).sort({ createdAt: -1 });
    const grandTotal = Number(payload.grandTotal ?? payload.totalAmount ?? jc.grandTotal ?? 0);
    if (est) {
      est.status = "PENDING_APPROVAL";
      if (payload.subtotal !== undefined) est.subtotal = Number(payload.subtotal);
      if (payload.discountAmount !== undefined) est.discountAmount = Number(payload.discountAmount);
      if (payload.taxAmount !== undefined) est.taxAmount = Number(payload.taxAmount);
      if (grandTotal > 0) est.grandTotal = grandTotal;
      if (Array.isArray(payload.items) && payload.items.length > 0) est.items = payload.items;
      await est.save();
    } else if (jc.branchId && jc.customerId) {
      est = await Estimate.create({
        jobOrderId: jc._id,
        branchId: jc.branchId,
        customerId: jc.customerId,
        customerSnapshot: jc.customerSnapshot,
        title: `Job Card ${jc.jobNo || jc.orderNo}`,
        status: "PENDING_APPROVAL",
        subtotal: Number(payload.subtotal ?? jc.subtotal ?? 0),
        discountAmount: Number(payload.discountAmount ?? jc.discountAmount ?? 0),
        taxAmount: Number(payload.taxAmount ?? jc.taxAmount ?? 0),
        grandTotal,
      });
    }

    jc.currentStage = "ESTIMATE_APPROVAL";
    await jc.save();
    return { jobCard: jc.toObject(), estimate: est ? est.toObject() : null };
  }

  async approveEstimateForJobCard(id, payload = {}) {
    const jc = await JobCard.findById(id);
    if (!jc) throw new Error("Job Card not found.");

    const est = await Estimate.findOne({ jobOrderId: jc._id }).sort({ createdAt: -1 });
    if (est) {
      est.status = "APPROVED";
      est.approvedAt = new Date();
      if (payload.advanceAmount !== undefined) {
        est.advanceAmount = Number(payload.advanceAmount || 0);
      }
      await est.save();
    }

    const advance = Number(payload.advanceAmount || 0);
    if (advance > 0) {
      jc.amountPaid = Math.min(jc.grandTotal, Number(jc.amountPaid || 0) + advance);
      jc.balanceDue = Math.max(0, round2(jc.grandTotal - jc.amountPaid));
      jc.paymentStatus = jc.balanceDue <= 0 ? "PAID" : "PARTIAL";
    }

    const jType = String(jc.jobType || "PRINT_ONLY").toUpperCase();
    jc.currentStage = jType === "PRINT_ONLY" ? "PRODUCTION_PLANNING" : "DESIGN_QUEUE";
    await jc.save();

    if (jc.currentStage === "PRODUCTION_PLANNING") {
      try {
        const ProductionPlanningService = require("../../production/services/productionPlanning.service");
        await ProductionPlanningService.createUnassignedOrder(jc._id);
      } catch (poErr) {
        console.warn("[JobCard -> ProductionOrder] Auto-create failed:", poErr.message);
      }
    }

    return { jobCard: jc.toObject(), estimate: est ? est.toObject() : null };
  }

  async rejectEstimateForJobCard(id, payload = {}) {
    const jc = await JobCard.findById(id);
    if (!jc) throw new Error("Job Card not found.");

    const est = await Estimate.findOne({ jobOrderId: jc._id }).sort({ createdAt: -1 });
    if (est) {
      est.status = "REJECTED";
      est.rejectedAt = new Date();
      if (payload.reason) est.notes = String(payload.reason);
      await est.save();
    }

    jc.currentStage = "ESTIMATION";
    await jc.save();
    return { jobCard: jc.toObject(), estimate: est ? est.toObject() : null };
  }
}

module.exports = new JobCardService();
module.exports.calculateLineItem = calculateLineItem;
module.exports.calculateJobCardTotals = calculateJobCardTotals;
