const JobOrderMaster = require("../models/JobOrderMaster");

const parseTaxPercent = (taxLabel, fallback = 18) => {
  if (taxLabel === undefined || taxLabel === null || taxLabel === "") {
    return Number(fallback) || 0;
  }
  const match = String(taxLabel).match(/(\d+(?:\.\d+)?)/);
  return match ? Number(match[1]) : Number(fallback) || 0;
};

exports.listMasters = async (req, res, next) => {
  try {
    const { category, search, activeOnly } = req.query;
    const filter = {};
    if (category && category !== "ALL") {
      filter.category = String(category).toUpperCase();
    }
    if (activeOnly === "true" || activeOnly === true) {
      filter.isActive = true;
    }
    if (search && String(search).trim()) {
      const q = String(search).trim();
      filter.$or = [
        { name: { $regex: q, $options: "i" } },
        { mediaName: { $regex: q, $options: "i" } },
        { subCategory: { $regex: q, $options: "i" } },
        { itemCode: { $regex: q, $options: "i" } },
        { size: { $regex: q, $options: "i" } },
      ];
    }

    const items = await JobOrderMaster.find(filter)
      .sort({ category: 1, name: 1 })
      .lean();

    res.json({ success: true, data: items });
  } catch (err) {
    next(err);
  }
};

exports.createMaster = async (req, res, next) => {
  try {
    const payload = { ...req.body };
    if (payload.category) {
      payload.category = String(payload.category).toUpperCase();
    }
    if (payload.taxPercent === undefined) {
      payload.taxPercent = parseTaxPercent(payload.taxLabel, 18);
    }
    const created = await JobOrderMaster.create(payload);
    res.status(201).json({ success: true, data: created });
  } catch (err) {
    next(err);
  }
};

exports.updateMaster = async (req, res, next) => {
  try {
    const payload = { ...req.body };
    if (payload.category) {
      payload.category = String(payload.category).toUpperCase();
    }
    if (payload.taxLabel && payload.taxPercent === undefined) {
      payload.taxPercent = parseTaxPercent(payload.taxLabel, 18);
    }
    const updated = await JobOrderMaster.findByIdAndUpdate(
      req.params.id,
      payload,
      { new: true, runValidators: true }
    );
    if (!updated) {
      return res.status(404).json({ success: false, message: "Master item not found" });
    }
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
};

exports.deleteMaster = async (req, res, next) => {
  try {
    const deleted = await JobOrderMaster.findByIdAndDelete(req.params.id);
    if (!deleted) {
      return res.status(404).json({ success: false, message: "Master item not found" });
    }
    res.json({ success: true, message: "Master item deleted" });
  } catch (err) {
    next(err);
  }
};

exports.bulkImportMasters = async (req, res, next) => {
  try {
    const { category, rows = [], replaceExisting = false } = req.body;
    const cat = String(category || "FLEX").toUpperCase();
    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({ success: false, message: "No rows provided for import" });
    }

    if (replaceExisting) {
      await JobOrderMaster.deleteMany({ category: cat });
    }

    const docs = rows
      .filter((r) => r && (r.name || r.mediaName || r.MediaName || r.Name))
      .map((r) => {
        const taxLabel = r.taxLabel || r.Tax || "GST-18";
        return {
          category: cat,
          name: String(r.name || r.Name || r.mediaName || r.MediaName || "").trim(),
          mediaName: String(r.mediaName || r.MediaName || "").trim(),
          subCategory: String(r.subCategory || r.SubCategory || "").trim(),
          size: String(r.size || r.Size || "").trim(),
          quantity: Number(r.quantity || r.Quantity || 1),
          itemCode: String(r.itemCode || r.ItemCode || "").trim(),
          hsnCode: String(r.hsnCode || r.HSN || "0").trim(),
          saleRate: Number(r.saleRate ?? r.SaleRate ?? r.rate ?? 0),
          costRate: Number(r.costRate ?? r.CostRate ?? 0),
          unit: String(r.unit || r.Unit || "Nos").trim(),
          includingTax: Boolean(r.includingTax),
          taxLabel,
          taxPercent:
            r.taxPercent !== undefined
              ? Number(r.taxPercent)
              : parseTaxPercent(taxLabel, 18),
          isActive: r.isActive !== false,
        };
      });

    const inserted = await JobOrderMaster.insertMany(docs, { ordered: false });
    res.status(201).json({
      success: true,
      count: inserted.length,
      data: inserted,
    });
  } catch (err) {
    next(err);
  }
};
