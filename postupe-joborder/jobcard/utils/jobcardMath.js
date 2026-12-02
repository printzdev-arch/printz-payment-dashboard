export const round2 = (val) =>
  Math.round((Number(val || 0) + Number.EPSILON) * 100) / 100;

export const formatInr = (val) =>
  `₹${Number(val || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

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

export function toFeet(value, unit = "inch") {
  const num = Number(value || 0);
  if (!Number.isFinite(num) || num <= 0) return 0;
  const factor = UNIT_TO_FEET[String(unit || "inch").toLowerCase()] ?? 1 / 12;
  return round2(num * factor);
}

export function parseTaxPercent(taxLabel, fallback = 18) {
  if (taxLabel === undefined || taxLabel === null || taxLabel === "") {
    return Number(fallback) || 0;
  }
  const match = String(taxLabel).match(/(\d+(?:\.\d+)?)/);
  return match ? Number(match[1]) : Number(fallback) || 0;
}

export function calculateLineItem(rawItem = {}) {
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

  const widthValue = Math.max(0, Number(rawItem.widthValue ?? 0));
  const heightValue = Math.max(0, Number(rawItem.heightValue ?? 0));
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
    baseAmount = round2(rate);
  } else {
    baseAmount = round2(qty * rate);
  }

  const extraCharges =
    itemType === "FLEX" || itemType === "DIGITAL" || itemType === "OFFSET"
      ? round2(designCharge + otherCharge)
      : 0;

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
    ...rawItem,
    itemType,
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
    designCharge,
    otherCharge,
    discount,
    includingTax,
    taxLabel,
    taxPercent,
    amount,
    taxAmount,
    total,
  };
}

export function calculateJobCardTotals(items = [], billDiscount = 0, urgentCharge = 0) {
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
  return { items: computedItems, subtotal, discountAmount, urgentCharge: urgentAmt, taxAmount, grandTotal };
}

function splitCsvLine(line, delimiter = ",") {
  const result = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  result.push(cur.trim());
  return result;
}

export function parseMasterCsvText(text, category) {
  const lines = String(text || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const delimiter = lines[0].includes("\t") ? "\t" : ",";
  let headerIdx = lines.findIndex((l) => {
    const lower = l.toLowerCase();
    return (
      lower.includes("media name") ||
      lower.includes("item name") ||
      (lower.includes("name") && lower.includes("sale rate"))
    );
  });
  if (headerIdx === -1) headerIdx = 0;

  const headers = splitCsvLine(lines[headerIdx], delimiter).map((h) => h.toLowerCase());
  const rows = [];

  for (let i = headerIdx + 1; i < lines.length; i += 1) {
    const cols = splitCsvLine(lines[i], delimiter);
    if (cols.every((c) => !c)) continue;
    const get = (keys) => {
      for (const k of keys) {
        let idx = headers.findIndex((h) => h === k);
        if (idx === -1) idx = headers.findIndex((h) => h.includes(k));
        if (idx !== -1 && cols[idx] !== undefined) return cols[idx];
      }
      return "";
    };

    const cat = String(category).toUpperCase();
    if (cat === "FLEX") {
      const mediaName = get(["media name", "name"]);
      if (!mediaName) continue;
      rows.push({
        legacyId: get(["id"]),
        name: mediaName,
        mediaName,
        subCategory: get(["category"]),
        saleRate: Number(get(["sale rate/sq.ft", "sale rate", "rate"])) || 0,
        costRate: Number(get(["cost rate/sq.ft", "cost rate"])) || 0,
        unit: "Sq.Ft",
        includingTax: get(["including tax"]) === "1" || get(["including tax"]).toLowerCase() === "true",
        hsnCode: get(["hsn/sac", "hsn"]) || "0",
        taxLabel: get(["tax"]) || "GST-18",
      });
    } else if (cat === "DIGITAL" || cat === "OFFSET") {
      const itemName = get(["item name", "name"]);
      if (!itemName) continue;
      rows.push({
        legacyId: get(["id"]),
        name: itemName,
        mediaName: get(["media name"]),
        size: get(["size"]),
        quantity: Number(get(["quantity", "qty"])) || 1,
        saleRate: Number(get(["amount", "sale rate", "rate"])) || 0,
        unit: "Nos",
        includingTax: get(["including tax"]) === "1" || get(["including tax"]).toLowerCase() === "true",
        hsnCode: get(["hsn/sac", "hsn"]) || "0",
        taxLabel: get(["tax"]) || "GST-18",
      });
    } else {
      const itemName = get(["name", "item name"]);
      if (!itemName) continue;
      rows.push({
        legacyId: get(["id"]),
        name: itemName,
        itemCode: get(["item code"]),
        hsnCode: get(["hsn code", "hsn/sac", "hsn"]) || "0",
        saleRate: Number(get(["sale rate", "rate"])) || 0,
        costRate: Number(get(["purchase rate", "cost rate"])) || 0,
        subCategory: get(["category", "item type"]),
        unit: "Nos",
        includingTax: get(["including tax"]) === "1" || get(["including tax"]).toLowerCase() === "true",
        taxLabel: get(["tax"]) || "GST-18",
        availableStock: Number(get(["available stock", "stock"])) || 0,
      });
    }
  }
  return rows;
}
