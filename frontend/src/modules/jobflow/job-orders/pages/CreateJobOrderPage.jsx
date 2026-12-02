import { round2 } from "../../../../shared/utils/validation";
import React, { useState, useEffect, useRef } from "react";
import { useNavigate, useSearchParams, useLocation, useParams } from "react-router-dom";
import {
  Save,
  CheckCircle,
  Plus,
  Trash2,
  Upload,
  FileText,
  Sparkles,
  Search,
  ChevronDown,
  Check,
  X,
  RefreshCw,
  Edit2,
  Sliders,
  ClipboardList,
} from "lucide-react";
import JobFlowLayout from "../../../../layouts/JobFlowLayout/JobFlowLayout";
import CustomerModal from "../../customers/components/CustomerModal";
import JobTypeBadge from "../../shared/components/JobTypeBadge";
import { useMasterDefaults } from "../../master-settings";
import jobFlowApi from "../api/jobOrdersApi";
import { toast } from "react-toastify";
import { DateField } from "../../../../shared/ui/selects/CalendarSelect";
import StyledSelect from "../../../../shared/ui/selects/StyledSelect";
import Pagination from "../../../../shared/ui/Pagination";
import JobOrderItemModal from "../components/JobOrderItemModal";
import JobOrderMasterPanel from "../components/JobOrderMasterPanel";
import { formatInr } from "../utils/jobOrderMath";
import "../styles/job-orders.css";

const getManagerBranch = () => {
  try {
    const userBranch = localStorage.getItem("userBranchName");
    if (userBranch && userBranch.trim()) return userBranch.trim();
    const userObj = JSON.parse(localStorage.getItem("user") || "{}");
    if (userObj.branch && userObj.branch.trim()) return userObj.branch.trim();
    if (userObj.branchName && userObj.branchName.trim()) return userObj.branchName.trim();
    const printzUser = JSON.parse(localStorage.getItem("printz_user") || "{}");
    if (printzUser.branch && printzUser.branch.trim()) return printzUser.branch.trim();
    if (printzUser.branchName && printzUser.branchName.trim()) return printzUser.branchName.trim();
  } catch (e) {}
  return "Main Branch";
};

const getManagerBranchId = () => {
  try {
    const directBranchId = localStorage.getItem("userBranchId");
    if (directBranchId && /^[0-9a-fA-F]{24}$/.test(String(directBranchId).trim())) {
      return String(directBranchId).trim();
    }
    const userObj = JSON.parse(localStorage.getItem("user") || "{}");
    const uBranchId = userObj.branchId || (Array.isArray(userObj.branchIds) && userObj.branchIds[0]);
    if (uBranchId && /^[0-9a-fA-F]{24}$/.test(String(uBranchId).trim())) {
      return String(uBranchId).trim();
    }
    const printzUser = JSON.parse(localStorage.getItem("printz_user") || "{}");
    const pBranchId = printzUser.branchId || (Array.isArray(printzUser.branchIds) && printzUser.branchIds[0]);
    if (pBranchId && /^[0-9a-fA-F]{24}$/.test(String(pBranchId).trim())) {
      return String(pBranchId).trim();
    }
  } catch (e) {}
  return null;
};

// Orders are either collected at the branch or dispatched; the master list is not used here
const DELIVERY_METHODS = [{ name: "Branch Counter Self-Pickup" }, { name: "Local Dispatch / Delivery" }];

const MAX_UPLOAD_MB = 25;
const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024;

export const DEFAULT_PRODUCT_PRICES = {
  "Business Cards": 0.40,
  "Flyers / Leaflets": 0.50,
  "Brochures": 2.50,
  "Booklets / Catalogues": 8.00,
  "Posters (A3/A2/A1)": 15.00,
  "Banners (Roll-up / Tarpaulin)": 35.00,
  "Stickers / Labels": 0.35,
  "Letterheads": 0.60,
  "Envelopes": 0.80,
  "Presentation Folders": 4.50,
  "Money Packets": 1.20,
  "Notepads": 3.00,
};

export const getProductDefaultPrice = (productType, size = "", masterList = []) => {
  if (!productType) return 0;
  const match = (masterList || []).find(
    (it) => it.name && it.name.toLowerCase() === productType.toLowerCase()
  );
  if (match && Number(match.defaultPrice) > 0) {
    return Number(match.defaultPrice);
  }
  if (productType.includes("Poster")) {
    const s = String(size || "").toUpperCase();
    if (s.includes("A1")) return 25.00;
    if (s.includes("A2")) return 18.00;
    if (s.includes("A3")) return 10.00;
    return 15.00;
  }
  // Unknown product: no invented price, the user enters it
  return DEFAULT_PRODUCT_PRICES[productType] || 0;
};

// Date input needs yyyy-mm-dd in the user's own calendar day
const toDateInputValue = (value) => {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

// Job type is stored as free text; map it back to one of the three dropdown values
const normalizeJobType = (value) => {
  const t = String(value || "").toUpperCase();
  const hasPrint = t.includes("PRINT");
  const hasDesign = t.includes("DESIGN");
  if (hasPrint && hasDesign) return "Print & Design";
  if (hasDesign) return "Design Only";
  if (hasPrint) return "Print Only";
  return "";
};

// Only these stages (before the estimate is approved) can still be edited
const EDITABLE_STAGES = ["ENQUIRY", "ESTIMATION", "ESTIMATE_APPROVAL"];

/*
  Printing and Packing are default services of every job order. Each has its own cost
  (separate from the product cost). They are always the first two rows of finishingServices.
  The names "Print" / "Packing" match what the server uses, so it never adds a second copy.
*/
const DEFAULT_PRINT_RATE = 0.2; // per sheet
const DEFAULT_PACK_RATE = 0.2; // per pack of 100
const packsFor = (qty) => Math.max(1, Math.ceil((Number(qty) || 0) / 100));
const defaultPrintRow = (qty, src = {}) => {
  const q = Number(qty) > 0 ? Number(qty) : 1;
  return { config: "", unitPrice: DEFAULT_PRINT_RATE, quantity: q, unit: "sheets", ...src, id: "default-print", name: "Print", isDefault: true };
};
const defaultPackingRow = (qty, src = {}) => ({
  config: "Shrink Wrap", unitPrice: DEFAULT_PACK_RATE, quantity: packsFor(qty), unit: "packs", ...src, id: "default-packing", name: "Packing", isDefault: true,
});
const isDefaultServiceName = (n) => ["print", "printing", "packing"].includes(String(n || "").trim().toLowerCase());
// Put Print and Packing first, reusing the saved price / quantity when the list already has them
const withDefaultServices = (list = [], qty = 1) => {
  const find = (names) => list.find((f) => names.includes(String(f?.name || "").trim().toLowerCase()));
  const print = find(["print", "printing"]);
  const pack = find(["packing"]);
  const others = list.filter((f) => f && !isDefaultServiceName(f.name));
  return [
    defaultPrintRow(qty, print ? { config: print.config || undefined, unitPrice: Number(print.unitPrice) || 0, quantity: Number(print.quantity) || Number(qty) || 1, qtyManual: Boolean(print.qtyManual) } : {}),
    defaultPackingRow(qty, pack ? { config: pack.config || undefined, unitPrice: Number(pack.unitPrice) || 0, quantity: Number(pack.quantity) || packsFor(qty), qtyManual: Boolean(pack.qtyManual) } : {}),
    ...others,
  ];
};

export const CreateJobOrderPage = ({ isModal = false, onClose, onSuccess }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const preselectedCustomerId = searchParams.get("customerId");
  // /jobflow/jobs/:id/edit opens this page in edit mode
  const { id: editJobId } = useParams();
  const isEditMode = Boolean(editJobId) && !isModal;
  const [editJobNo, setEditJobNo] = useState("");
  const [editLoading, setEditLoading] = useState(isEditMode);

  const storedUser = (() => {
    try {
      return JSON.parse(localStorage.getItem("user") || "{}");
    } catch {
      return {};
    }
  })();
  const isDesigner = (storedUser.role || "").toLowerCase() === "designer" || location.pathname.includes("designer-jobs");

  const managerBranch = getManagerBranch();
  const managerBranchId = getManagerBranchId();
  // Only admins may pick another branch; managers and designers stay on their assigned branch
  const isBranchLocked = isEditMode || !["admin", "super_admin"].includes(String(storedUser.role || "").toLowerCase());
  const masterDefaults = useMasterDefaults();
  const [loading, setLoading] = useState(false);
  const [customers, setCustomers] = useState([]);
  const [branches, setBranches] = useState([]);

  // Customer search & combobox state
  const [customerSearchTerm, setCustomerSearchTerm] = useState("");
  const [isCustomerDropdownOpen, setIsCustomerDropdownOpen] = useState(false);
  const [isCustomerModalOpen, setIsCustomerModalOpen] = useState(false);
  const customerDropdownRef = useRef(null);

  // Close customer dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (customerDropdownRef.current && !customerDropdownRef.current.contains(e.target)) {
        setIsCustomerDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Live debounced customer search to ensure freshly created customers are always found
  useEffect(() => {
    if (!customerSearchTerm.trim() || customerSearchTerm.length < 2) return;
    const timer = setTimeout(() => {
      jobFlowApi.searchCustomers(customerSearchTerm)
        .then((res) => {
          const items = res?.data || (Array.isArray(res) ? res : []);
          if (Array.isArray(items) && items.length > 0) {
            setCustomers((prev) => {
              const ids = new Set(prev.map((c) => c._id || c.id));
              const fresh = items.filter((it) => !ids.has(it._id || it.id));
              return [...prev, ...fresh];
            });
          }
        })
        .catch(() => {});
    }, 250);
    return () => clearTimeout(timer);
  }, [customerSearchTerm]);

  // Form State
  const [sideTab, setSideTab] = useState("upload"); // "upload" | "preview"
  const [formData, setFormData] = useState({
    customerId: "",
    customerName: "",
    customerCode: "",
    customerPhone: "",
    customerEmail: "",
    branchId: managerBranchId || "",
    branchName: managerBranch || "Main Branch",
    jobType: "",
    jobTitle: "",
    targetDueDate: "",
    priority: "NORMAL",
    deliveryMethod: "",
    // Print Only jobs can skip quality control; it is on for every job by default
    qcRequired: true,
    remarks: "",

    productType: "",
    quantity: "",
    unitPrice: "",
    unitPriceManuallyEdited: false,
    paperType: "",
    paperGsm: "",
    size: "",
    color: "",
    printingSide: "",
    lamination: "",
    finishing: "",
    proofRequirement: "",

    finishingServices: [],
    additionalServices: [],

    uploadedFiles: [],
    specialInstructions: "",
  });

  // Edit mode: fetch the existing job order and fill the form with it
  useEffect(() => {
    if (!isEditMode) return undefined;
    let cancelled = false;
    (async () => {
      try {
        const res = await jobFlowApi.getJobOrderById(editJobId);
        const job = res?.data || res;
        if (cancelled) return;
        if (!job || !(job._id || job.id)) throw new Error("Job order not found");

        const stage = String(job.currentStage || job.stage || "").toUpperCase();
        const editable =
          job.canEdit !== undefined
            ? job.canEdit
            : job.estimationStatus !== "APPROVED" && EDITABLE_STAGES.includes(stage);
        if (!editable) {
          toast.error("This job order can no longer be edited because its estimate has been approved.");
          navigate("/jobflow/jobs", { replace: true });
          return;
        }

        const specs = job.specs || {};
        const firstItem = (job.items && job.items[0]) || {};
        const itemSpecs = firstItem.specifications || {};
        const pick = (key) => specs[key] ?? itemSpecs[key] ?? firstItem[key] ?? "";

        let finishing = Array.isArray(job.finishingServices) ? job.finishingServices : [];
        if (finishing.length === 0 && Array.isArray(job.items)) {
          finishing = job.items
            .filter((it) => it.itemType === "FINISHING" || String(it.itemName || "").toLowerCase().startsWith("finishing"))
            .map((it) => ({
              name: String(it.itemName || "").replace(/^finishing:\s*/i, ""),
              config: String(it.description || "").replace(/\s*\(.*\)\s*$/, "") || "Standard",
              unitPrice: Number(it.unitRate || it.unitPrice || 0),
              quantity: Number(it.quantity || 0),
              unit: String(it.unit || "sheets").toLowerCase(),
            }));
        }
        const finishingServices = finishing.map((f, idx) => {
          const quantity = Number(f.quantity) || Number(job.quantity) || 1;
          const unitPrice = Number(f.unitPrice) || 0;
          return {
            ...f,
            id: f.id || `edit-${idx}-${Date.now()}`,
            name: f.name,
            config: f.config || "Standard",
            unit: f.unit || "sheets",
            quantity,
            unitPrice,
            total: Math.round(quantity * unitPrice * 100) / 100,
            qtyManual: true,
          };
        });

        const jobQty = Number(job.quantity) || Number(specs.quantity) || Number(firstItem.quantity) || "";
        const unitPrice = specs.unitPrice ?? firstItem.unitRate ?? firstItem.unitPrice ?? "";
        const branchObj = job.branchId && typeof job.branchId === "object" ? job.branchId : null;
        const snapshot = job.customerSnapshot || {};
        const customerRef = job.customerId && typeof job.customerId === "object" ? job.customerId : null;
        const customerIdValue = String(customerRef?._id || job.customerId || "");

        setEditJobNo(job.jobNo || "");
        setFormData((prev) => ({
          ...prev,
          customerId: customerIdValue,
          customerName: job.customerName || snapshot.name || customerRef?.name || "",
          customerCode: customerRef?.customerCode || "",
          customerPhone: job.customerPhone || snapshot.mobile || "",
          customerEmail: job.customerEmail || snapshot.email || "",
          branchId: String(branchObj?._id || job.branchId || ""),
          branchName: job.branchName || branchObj?.name || prev.branchName,
          jobType: normalizeJobType(job.jobType || specs.jobType),
          jobTitle: job.title || "",
          targetDueDate: toDateInputValue(job.dueDate),
          priority: ["URGENT", "HIGH", "RUSH"].includes(String(job.priority || "").toUpperCase()) ? "URGENT" : "NORMAL",
          deliveryMethod: job.deliveryMethod || "",
          qcRequired: job.qcRequired !== false,
          remarks: job.remarks || job.notes || "",
          specialInstructions: job.specialInstructions || "",
          productType: pick("productType"),
          quantity: jobQty,
          unitPrice: unitPrice === "" ? "" : Number(unitPrice),
          unitPriceManuallyEdited: unitPrice !== "",
          paperType: pick("paperType"),
          paperGsm: pick("paperGsm"),
          size: pick("size"),
          color: pick("color"),
          printingSide: pick("printingSide"),
          finishingServices: withDefaultServices(finishingServices, jobQty).map((s) =>
            s.id === "default-print" ? { ...s, config: pick("color") || s.config || "" } : s
          ),
          additionalServices: Array.isArray(job.additionalServices) ? job.additionalServices : [],
          uploadedFiles: Array.isArray(job.attachments) ? job.attachments : [],
        }));

        // Fill the customer box with "CODE - Name" (the code comes from the customer record)
        let label = job.customerName || snapshot.name || "";
        if (customerIdValue) {
          try {
            const custRes = await jobFlowApi.getCustomerById(customerIdValue);
            const cust = custRes?.data || custRes;
            if (!cancelled && cust && (cust._id || cust.id)) {
              setCustomers((prev) => (prev.some((c) => (c._id || c.id) === (cust._id || cust.id)) ? prev : [cust, ...prev]));
              const code = cust.customerCode || cust.code || "";
              setFormData((prev) => ({ ...prev, customerCode: code }));
              label = `${code} - ${cust.name || cust.companyName || label}`.replace(/^ - /, "");
            }
          } catch (_) {}
        }
        if (!cancelled) setCustomerSearchTerm(label);
      } catch (err) {
        if (cancelled) return;
        toast.error(err.response?.data?.message || "Could not load the job order for editing.");
        navigate("/jobflow/jobs", { replace: true });
      } finally {
        if (!cancelled) setEditLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editJobId]);

  const selectCustomer = (cust) => {
    setFormData((prev) => ({
      ...prev,
      customerId: cust._id || cust.id,
      customerName: cust.name || cust.companyName || "",
      customerCode: cust.customerCode || cust.code || "",
      customerPhone: cust.phone || cust.mobile || "",
      customerEmail: cust.email || "",
      branchName: prev.branchName || managerBranch || "Main Branch",
    }));
    setCustomerSearchTerm(`${cust.customerCode || cust.code || ""} - ${cust.name || cust.companyName || ""}`.replace(/^ - /, ""));
    setIsCustomerDropdownOpen(false);
  };

  useEffect(() => {
    if (preselectedCustomerId) {
      jobFlowApi.getCustomerById(preselectedCustomerId)
        .then((res) => {
          const cust = res?.data || res;
          if (cust && (cust._id || cust.id)) {
            setCustomers((prev) => {
              const exists = prev.some((c) => (c._id || c.id) === (cust._id || cust.id));
              return exists ? prev : [cust, ...prev];
            });
            selectCustomer(cust);
          }
        })
        .catch(() => {});
    }

    jobFlowApi.getCustomers({ limit: 50 })
      .then((res) => {
        const list = res?.data?.items || res?.data || [];
        if (Array.isArray(list)) {
          setCustomers((prev) => {
            const existingIds = new Set(prev.map((c) => c._id || c.id));
            const fresh = list.filter((c) => !existingIds.has(c._id || c.id));
            return [...prev, ...fresh];
          });
          if (preselectedCustomerId) {
            const match = list.find((c) => (c._id || c.id) === preselectedCustomerId);
            if (match) selectCustomer(match);
          }
        }
      })
      .catch(() => {});

    jobFlowApi.getBranches()
      .then((res) => {
        if (res?.data && Array.isArray(res.data)) {
          const list = res.data;
          setBranches(list);

          // Resolve and bind branch manager's branch
          const mgrBranchName = getManagerBranch();
          const mgrBranchId = getManagerBranchId();
          const matchedBranch = list.find((b) => {
            const bId = (b._id || b.id || "").toString();
            if (mgrBranchId && bId === mgrBranchId) return true;
            const bName = (b.name || b.branchName || "").trim().toLowerCase();
            const bCode = (b.code || b.branchCode || "").trim().toLowerCase();
            const target = (mgrBranchName || "").trim().toLowerCase();
            return bName === target || bCode === target;
          });

          if (matchedBranch && !isEditMode) {
            setFormData((prev) => ({
              ...prev,
              branchId: matchedBranch._id || matchedBranch.id,
              branchName: matchedBranch.branchName || matchedBranch.name || prev.branchName,
            }));
          }
        }
      })
      .catch(() => {});
  }, [preselectedCustomerId]);

  const selectedLabel = formData.customerId ? `${formData.customerCode} - ${formData.customerName}` : "";
  const isInputShowingSelectedLabel = Boolean(selectedLabel && customerSearchTerm.trim().toLowerCase() === selectedLabel.trim().toLowerCase());

  const filteredCustomers = customers.filter((c) => {
    if (!customerSearchTerm.trim() || isInputShowingSelectedLabel) return true;
    const term = customerSearchTerm.toLowerCase().trim();
    const name = (c.name || c.companyName || "").toLowerCase();
    const code = (c.customerCode || c.code || "").toLowerCase();
    const phone = (c.phone || c.mobile || "").toLowerCase();
    const email = (c.email || "").toLowerCase();
    return name.includes(term) || code.includes(term) || phone.includes(term) || email.includes(term);
  });

  const handleInputChange = (field, value) => {
    setFormData((prev) => {
      const updated = { ...prev, [field]: value };
      if (field === "productType" || field === "size") {
        const pType = field === "productType" ? value : prev.productType;
        const pSize = field === "size" ? value : prev.size;
        // A different product starts from its own price again; a size change keeps a manual price
        if (field === "productType") updated.unitPriceManuallyEdited = false;
        if (!updated.unitPriceManuallyEdited) {
          updated.unitPrice = getProductDefaultPrice(pType, pSize, masterDefaults.productTypes) || "";
        }
      }
      if (field === "quantity") {
        const newQty = Number(value) > 0 ? Number(value) : "";
        if (newQty && prev.finishingServices.length > 0) {
          // Rows whose quantity was typed by hand (e.g. packs) keep it
          updated.finishingServices = prev.finishingServices.map((s) => {
            if (s.qtyManual) return s;
            const q = s.id === "default-packing" ? packsFor(newQty) : newQty;
            return { ...s, quantity: q, total: Math.round(q * Number(s.unitPrice || 0) * 100) / 100 };
          });
        }
      }
      // The Printing row has no config list of its own: it uses the Color chosen above
      if (field === "color") {
        updated.finishingServices = (updated.finishingServices || prev.finishingServices).map((s) =>
          s.id === "default-print" ? { ...s, config: value || "" } : s
        );
      }
      // QC can only be switched off for Print Only; any other type goes back to "QC required"
      if (field === "jobType" && value !== "Print Only") {
        updated.qcRequired = true;
      }
      if (field === "unitPrice") {
        updated.unitPriceManuallyEdited = true;
      }
      return updated;
    });
  };

  // Printing and Packing are default steps of every production order, so they are never picked as finishing services
  const DEFAULT_STEP_NAMES = ["print", "printing", "packing", "packing & bundling"];
  const availableFinishingServices = (
    masterDefaults.finishingServicesList.length > 0
      ? masterDefaults.finishingServicesList.map((s) => s.name)
      : [
          "Lamination",
          "Cutting",
          "Trimming",
          "Binding",
          "Folding",
          "Creasing",
          "Die Cutting",
          "Foiling",
          "UV Coating",
          "Mounting",
          "Perforation",
          "Numbering",
        ]
  ).filter((name) => !DEFAULT_STEP_NAMES.includes(String(name || "").trim().toLowerCase()));

  const getDefaultConfig = (name) => {
    const n = String(name || "").toLowerCase();
    if (n.includes("lamination")) return "Matte";
    if (n.includes("foil")) return "Gold Foil Stamping";
    if (n.includes("uv")) return "Spot UV (Front)";
    if (n.includes("pack")) return "Shrink Wrap";
    if (n.includes("bind")) return "Spiral (Black)";
    if (n.includes("fold") || n.includes("creas")) return "Half Fold";
    if (n.includes("cut") || n.includes("trim")) return "Trim to 90 x 54 mm";
    return "Standard";
  };

  const handleAddFinishingRow = () => {
    const currentQty = Number(formData.quantity) > 0 ? Number(formData.quantity) : 1;
    const unused = availableFinishingServices.find(
      (s) => !formData.finishingServices.some((f) => f.name === s)
    ) || availableFinishingServices[0] || "Lamination";

    const newRow = {
      id: Date.now(),
      name: unused,
      config: getDefaultConfig(unused),
      unitPrice: 0,
      quantity: currentQty,
      total: 0,
      unit: "sheets",
    };

    setFormData((prev) => ({
      ...prev,
      finishingServices: [...prev.finishingServices, newRow],
    }));
  };

  const handleFinishingServiceChange = (id, newName) => {
    setFormData((prev) => ({
      ...prev,
      finishingServices: prev.finishingServices.map((s) => {
        if (s.id === id) {
          return {
            ...s,
            name: newName,
            config: getDefaultConfig(newName),
          };
        }
        return s;
      }),
    }));
  };

  const removeFinishingService = (id) => {
    setFormData((prev) => ({
      ...prev,
      finishingServices: prev.finishingServices.filter((s) => s.id !== id),
    }));
  };

  const currentQuantity = Number(formData.quantity) > 0 ? Number(formData.quantity) : 0;
  // An empty price box means "use the default"; a typed 0 stays 0
  const currentUnitPrice =
    formData.unitPrice !== "" && formData.unitPrice !== null && Number.isFinite(Number(formData.unitPrice))
      ? Number(formData.unitPrice)
      : getProductDefaultPrice(formData.productType, formData.size, masterDefaults.productTypes);
  const productCost = round2(currentQuantity * Math.max(0, currentUnitPrice));

  // Row totals are always quantity x price, never a cached value
  // Text, negative or infinite values count as 0, so a total can never be NaN or negative
  const amountOf = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);
  const finishingRowTotal = (s) => round2(amountOf(s.quantity) * amountOf(s.unitPrice));
  const finishingTotal = round2(formData.finishingServices.reduce((sum, s) => sum + finishingRowTotal(s), 0));

  // Product, Printing and Packing each have their own cost; the rest are the optional finishing services
  const printingCost = round2(formData.finishingServices.filter((s) => s.id === "default-print").reduce((a, s) => a + finishingRowTotal(s), 0));
  const packingCost = round2(formData.finishingServices.filter((s) => s.id === "default-packing").reduce((a, s) => a + finishingRowTotal(s), 0));
  const otherFinishingServices = formData.finishingServices.filter((s) => !s.isDefault);
  const otherFinishingTotal = round2((finishingTotal - printingCost - packingCost));

  const grandTotal = round2((productCost + finishingTotal));

  const handleFileUpload = (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const accepted = files.filter((f) => f.size <= MAX_UPLOAD_BYTES);
    if (accepted.length < files.length) {
      toast.error(`Files larger than ${MAX_UPLOAD_MB} MB were skipped.`);
    }
    if (accepted.length === 0) {
      e.target.value = "";
      return;
    }

    // Keep the real File so it can be uploaded once the job order exists
    const newEntries = accepted.map((f) => ({
      name: f.name,
      size: `${(f.size / (1024 * 1024)).toFixed(1)} MB`,
      type: "Artwork File",
      file: f,
    }));

    setFormData((prev) => ({
      ...prev,
      uploadedFiles: [...prev.uploadedFiles, ...newEntries],
    }));
    toast.success(`${accepted.length} file(s) attached.`);
    e.target.value = "";
  };

  const removeFile = (idx) => {
    setFormData((prev) => ({
      ...prev,
      uploadedFiles: prev.uploadedFiles.filter((_, i) => i !== idx),
    }));
  };

  const handleSubmitJob = async (isDraft = false) => {
    if (!formData.customerId && !formData.customerName) {
      toast.error("Please select or specify a customer.");
      return;
    }
    if (cart.length === 0) {
      toast.error("Please add at least one item to the order.");
      return;
    }
    if (!formData.targetDueDate) {
      toast.error("Please select a Target Due Date.");
      return;
    }
    const todayStr = new Date().toISOString().slice(0, 10);
    if (!isEditMode && formData.targetDueDate < todayStr) {
      toast.error("Target Due Date cannot be in the past.");
      return;
    }
    if (formData.unitPrice !== "" && Number(formData.unitPrice) < 0) {
      toast.error("Unit Price cannot be negative.");
      return;
    }

    setLoading(true);
    try {
      let selectedBranchId = formData.branchId;
      // Strictly resolve to branch manager's branch if missing or invalid
      if (!selectedBranchId || !/^[0-9a-fA-F]{24}$/.test(selectedBranchId)) {
        selectedBranchId = getManagerBranchId();
      }
      if (!selectedBranchId || !/^[0-9a-fA-F]{24}$/.test(selectedBranchId)) {
        const mgrBranch = getManagerBranch();
        const matched = branches.find(
          (b) =>
            (b.name && b.name.toLowerCase().includes(mgrBranch.toLowerCase())) ||
            (b.branchName && b.branchName.toLowerCase().includes(mgrBranch.toLowerCase())) ||
            (b.code && b.code.toLowerCase().includes(mgrBranch.toLowerCase()))
        );
        if (matched) selectedBranchId = matched._id || matched.id;
      }
      if (!selectedBranchId || !/^[0-9a-fA-F]{24}$/.test(selectedBranchId)) {
        toast.error("Your branch could not be determined. Please log in again.");
        setLoading(false);
        return;
      }

      const payload = {
        branchId: selectedBranchId || undefined,
        customerId: formData.customerId || undefined,
        customerName: formData.customerName,
        customerPhone: formData.customerPhone,
        customerEmail: formData.customerEmail,
        branchName: formData.branchName,
        jobType: cart[0]?.jobType || formData.jobType || "Print Only",
        title: formData.jobTitle || cart[0]?.description || cart[0]?.particular || "Custom Print Order",
        dueDate: formData.targetDueDate,
        priority: formData.priority || "NORMAL",
        deliveryMethod: formData.deliveryMethod || "Branch Counter Self-Pickup",
        qcRequired: formData.jobType === "Print Only" ? formData.qcRequired !== false : true,
        quantity: cart.reduce((s, it) => s + Number(it.qty || 1), 0) || 1,
        urgentCharge: formData.priority === "URGENT" ? Number(urgentCharge || 0) : 0,
        deliveryCharge: formData.deliveryMethod === "Local Dispatch / Delivery" ? Number(deliveryCharge || 0) : 0,
        remarks: formData.remarks,
        notes: formData.remarks,
        specialInstructions: formData.specialInstructions,
        status: isDraft ? "DRAFT" : "SUBMITTED",
        subtotal: cart.reduce((s, it) => s + Number(it.amount || 0), 0),
        grandTotal: cart.reduce((s, it) => s + Number(it.total || 0), 0) + (formData.priority === "URGENT" ? Number(urgentCharge || 0) : 0) + (formData.deliveryMethod === "Local Dispatch / Delivery" ? Number(deliveryCharge || 0) : 0),
        estimatedPrice: cart.reduce((s, it) => s + Number(it.total || 0), 0) + (formData.priority === "URGENT" ? Number(urgentCharge || 0) : 0) + (formData.deliveryMethod === "Local Dispatch / Delivery" ? Number(deliveryCharge || 0) : 0),
        totalAmount: cart.reduce((s, it) => s + Number(it.total || 0), 0) + (formData.priority === "URGENT" ? Number(urgentCharge || 0) : 0) + (formData.deliveryMethod === "Local Dispatch / Delivery" ? Number(deliveryCharge || 0) : 0),
        items: cart.map((it, idx) => ({
          lineNo: idx + 1,
          itemName: it.description || it.particular || it.mediaType || it.itemType,
          quantity: Number(it.qty || 1),
          unit: it.unit || "Nos",
          unitPrice: Number(it.rate || 0),
          unitRate: Number(it.rate || 0),
          amount: Number(it.amount || 0),
          totalPrice: Number(it.total || 0),
          productType: it.mediaType || it.itemType,
          specifications: {
            productType: it.mediaType || it.itemType,
            size: it.widthFeet && it.heightFeet ? `${it.widthFeet}x${it.heightFeet} ft (${it.areaFeet} Sq.Ft)` : it.size || "",
          },
          ...it,
        })),
        specs: {
          jobType: cart[0]?.jobType || formData.jobType || "Print Only",
          productType: formData.productType,
          quantity: cart.reduce((s, it) => s + Number(it.qty || 1), 0) || 1,
        urgentCharge: formData.priority === "URGENT" ? Number(urgentCharge || 0) : 0,
        deliveryCharge: formData.deliveryMethod === "Local Dispatch / Delivery" ? Number(deliveryCharge || 0) : 0,
          unitPrice: currentUnitPrice,
          productCost: productCost,
          paperType: formData.paperType,
          paperGsm: formData.paperGsm,
          size: formData.size,
          color: formData.color,
          printingSide: formData.printingSide,
          lamination: (formData.finishingServices.find((s) => s.name?.toLowerCase().includes("lamination"))?.config) || formData.lamination || "",
          finishing: otherFinishingServices.map((s) => s.name).join(", ") || formData.finishing || "",
        },
        finishingServices: formData.finishingServices,
        additionalServices: formData.additionalServices,
        // The File objects themselves are uploaded after the job exists; only the names are sent here
        attachments: formData.uploadedFiles.map(({ file, ...meta }) => meta),
      };

      console.log("CREATE JOB PAYLOAD:", payload);
      const res = isEditMode ? await jobFlowApi.updateJobOrder(editJobId, payload) : await jobFlowApi.createJobOrder(payload);
      console.log("CREATE JOB RESPONSE:", res);
      toast.success(isEditMode ? "Job Order updated successfully!" : isDraft ? "Job saved as draft." : "Job Order created successfully!");
      const newId = isEditMode ? editJobId : res?.data?._id || res?.data?.id || (res?.data && typeof res.data === "string" ? res.data : "");

      if (newId) {
        const failedUploads = [];
        for (const entry of formData.uploadedFiles) {
          if (!entry.file) continue;
          try {
            const body = new FormData();
            body.append("file", entry.file);
            body.append("entityType", "JOB_ORDER");
            body.append("entityId", newId);
            const up = await jobFlowApi.uploadAttachment(body);
            const att = up?.data || up || {};
            await jobFlowApi.uploadJobFile(newId, {
              fileName: entry.file.name,
              fileCategory: "REFERENCE",
              fileSize: entry.file.size,
              mimeType: entry.file.type,
              attachmentId: att._id || att.id || null,
              fileUrl: att.fileUrl || att.url || "",
            });
          } catch (_) {
            failedUploads.push(entry.name);
          }
        }
        if (failedUploads.length > 0) {
          toast.warn(`Job ${isEditMode ? "updated" : "created"}, but these files could not be uploaded: ${failedUploads.join(", ")}`);
        }
      }
      if (newId) {
        try {
          localStorage.setItem("printz_active_job_id", newId);
        } catch (_) {}
      }
      if (isEditMode) {
        // The backend submits the edited order for estimate approval again, so nothing else to create here
        navigate(`/jobflow/estimates?jobId=${newId}`);
      } else if (isDraft) {
        navigate(`/jobflow/jobs${newId ? `?id=${newId}` : ""}`);
      } else {
        if (newId) {
          try {
            const qty = Number(formData.quantity) || 1;
            const baseRate = currentUnitPrice;
            const estimateItems = [
              {
                lineNo: 1,
                itemName: formData.jobTitle || `${formData.productType || "Print Job"} - ${qty} pcs`,
                description: `${formData.paperType || "Standard"} ${formData.paperGsm || ""} (${formData.size || "Standard"})`,
                unitRate: baseRate,
                unitPrice: baseRate,
                quantity: qty,
                amount: productCost,
                totalPrice: productCost,
                unit: "PCS",
                taxRate: 0,
              },
              ...(formData.finishingServices || []).map((svc, idx) => ({
                lineNo: idx + 2,
                itemName: `Finishing: ${svc.name}`,
                description: `${svc.config || "Standard"} (${svc.quantity || qty} ${svc.unit || "sheets"})`,
                unitRate: Number(svc.unitPrice) || 0,
                unitPrice: Number(svc.unitPrice) || 0,
                quantity: Number(svc.quantity) || qty,
                unit: (svc.unit || "PCS").toUpperCase(),
                amount: finishingRowTotal(svc),
                totalPrice: finishingRowTotal(svc),
                taxRate: 0,
              })),
            ];
            await jobFlowApi.submitEstimate(newId, {
              items: estimateItems,
              finishingServices: formData.finishingServices || [],
              subtotal: grandTotal,
              grandTotal: grandTotal,
              total: grandTotal,
              discountAmount: 0,
              taxRate: 0,
              taxAmount: 0,
            });
          } catch (e) {
            console.warn("Auto submit estimate:", e);
          }
        }
        if (onSuccess) {
          toast.success(isDesigner ? "Designer Job Order created successfully!" : "Job order created successfully!");
          onSuccess(res?.data || res);
          return;
        }
        if (isDesigner) {
          toast.success("Designer Job Order created successfully!");
          navigate(`/jobflow/designer-jobs?id=${newId || ""}`);
        } else {
          navigate(`/jobflow/estimates?jobId=${newId || ""}&new=true`);
        }
      }
    } catch (err) {
      toast.error(err.response?.data?.message || (isEditMode ? "Failed to update job order" : "Failed to create job order"));
    } finally {
      setLoading(false);
    }
  };

  const handleCancelClick = () => {
    if (onClose) {
      onClose();
    } else if (isEditMode) {
      navigate(-1);
    } else {
      navigate(isDesigner ? "/jobflow/designer-jobs" : "/jobflow/jobs");
    }
  };

  const [activeTab, setActiveTab] = useState("ORDER");
  const [masters, setMasters] = useState([]);
  const [loadingMasters, setLoadingMasters] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState("FLEX");
  const [catalogSearch, setCatalogSearch] = useState("");
  const [catalogPage, setCatalogPage] = useState(1);
  const [catalogPageSize, setCatalogPageSize] = useState(12);
  const [cart, setCart] = useState([]);
  const [urgentCharge, setUrgentCharge] = useState(0);
  const [deliveryCharge, setDeliveryCharge] = useState(0);
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingCartIndex, setEditingCartIndex] = useState(null);
  const [modalMaster, setModalMaster] = useState(null);
  const [modalInitialItem, setModalInitialItem] = useState(null);

  const BILLING_CATEGORIES = [
    { key: "FLEX", label: "WFP" },
    { key: "DIGITAL", label: "DIGITAL PRINTING" },
    { key: "PRE_PRESS", label: "PRE PRESS" },
    { key: "GENERAL", label: "GIFTING" },
    { key: "POST_PRESS", label: "POST PRESS" },
    { key: "SPECIALIZED_PRINTING", label: "SPECIALIZED PRINTING" },
    { key: "OFFSET", label: "OFFSET" },
    { key: "OTHER", label: "OTHER ITEMS" },
  ];

  const loadMasters = async () => {
    setLoadingMasters(true);
    try {
      const list = await jobFlowApi.listMasters();
      setMasters(Array.isArray(list) ? list : []);
    } catch {
      setMasters([]);
    } finally {
      setLoadingMasters(false);
    }
  };

  useEffect(() => {
    loadMasters();
  }, []);

  const filteredMasters = React.useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    return masters.filter((m) => {
      if (selectedCategory !== "ALL" && selectedCategory !== "OTHER") {
        if (String(m.category || "").toUpperCase() !== selectedCategory) return false;
      }
      if (!q) return true;
      return (
        (m.name || "").toLowerCase().includes(q) ||
        (m.mediaName || "").toLowerCase().includes(q) ||
        (m.subCategory || "").toLowerCase().includes(q) ||
        (m.size || "").toLowerCase().includes(q) ||
        (m.itemCode || "").toLowerCase().includes(q)
      );
    });
  }, [masters, selectedCategory, catalogSearch]);

  const paginatedMasters = React.useMemo(() => {
    const start = (catalogPage - 1) * catalogPageSize;
    return filteredMasters.slice(start, start + catalogPageSize);
  }, [filteredMasters, catalogPage, catalogPageSize]);

  const handleSaveCartItem = (item) => {
    setCart((prev) => {
      if (editingCartIndex !== null && editingCartIndex >= 0) {
        const next = [...prev];
        next[editingCartIndex] = item;
        return next;
      }
      return [...prev, item];
    });
    setItemModalOpen(false);
    setEditingCartIndex(null);
    setModalMaster(null);
    setModalInitialItem(null);
  };

  const formBody = (
    <div className="jc-wrapper">
      <div className="jc-header-bar" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.75rem" }}>
        <div className="jc-tab-nav" style={{ display: "flex", gap: "0.4rem", background: "#f0fdf6", padding: "0.3rem", borderRadius: "999px" }}>
          <button
            type="button"
            className={`jc-tab-btn ${activeTab === "ORDER" ? "active" : ""}`}
            onClick={() => setActiveTab("ORDER")}
            style={{
              display: "inline-flex", alignItems: "center", gap: "0.45rem", padding: "0.5rem 1rem", borderRadius: "999px", border: "none", cursor: "pointer", fontWeight: 600, fontSize: "0.84rem",
              background: activeTab === "ORDER" ? "#059669" : "#ffffff", color: activeTab === "ORDER" ? "#ffffff" : "#1e293b",
            }}
          >
            <ClipboardList size={15} /> Create Job Order
          </button>
          <button
            type="button"
            className={`jc-tab-btn ${activeTab === "MASTER" ? "active" : ""}`}
            onClick={() => setActiveTab("MASTER")}
            style={{
              display: "inline-flex", alignItems: "center", gap: "0.45rem", padding: "0.5rem 1rem", borderRadius: "999px", border: "none", cursor: "pointer", fontWeight: 600, fontSize: "0.84rem",
              background: activeTab === "MASTER" ? "#059669" : "#ffffff", color: activeTab === "MASTER" ? "#ffffff" : "#1e293b",
            }}
          >
            <Sliders size={15} /> Master Items
          </button>
        </div>
        <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
          <div className="jc-order-badge">
            <span>{isEditMode ? `Job No: ${editJobNo || ""}` : "New Job Order"}</span>
          </div>
          <div className="jc-order-badge" style={{ background: "#f8fafc", color: "#334155", borderColor: "#e2e8f0" }}>
            <span>Branch: {getManagerBranch()}</span>
          </div>
        </div>
      </div>

      {activeTab === "MASTER" ? (
        <JobOrderMasterPanel masters={masters} onRefresh={loadMasters} />
      ) : (
      <div className="jc-billing-grid">
        {/* Left Panel: Master Catalog */}
        <div className="jc-catalog-panel">
          <div className="jc-search-row">
            <div className="jc-search-box" style={{ position: "relative", flex: 1 }}>
              <Search size={16} style={{ position: "absolute", left: "0.8rem", top: "50%", transform: "translateY(-50%)", color: "#94a3b8", pointerEvents: "none" }} />
              <input
                className="jf-input"
                style={{ paddingLeft: "2.3rem", height: "40px" }}
                placeholder={`Search ${selectedCategory === "FLEX" ? "wfp" : selectedCategory.toLowerCase()} items...`}
                value={catalogSearch}
                onChange={(e) => {
                  setCatalogSearch(e.target.value);
                  setCatalogPage(1);
                }}
              />
            </div>
            <button
              type="button"
              title="Refresh Masters"
              onClick={loadMasters}
              style={{ width: "40px", height: "40px", borderRadius: "9px", border: "1px solid #cbd5e1", background: "#ffffff", display: "inline-flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}
            >
              <RefreshCw size={16} className={loadingMasters ? "animate-spin" : ""} />
            </button>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.45rem" }}>
            {BILLING_CATEGORIES.map((c) => (
              <button
                key={c.key}
                type="button"
                onClick={() => {
                  setSelectedCategory(c.key);
                  setCatalogPage(1);
                }}
                style={{
                  padding: "0.4rem 0.85rem", borderRadius: "999px", border: "1px solid #e2e8f0", fontSize: "0.76rem", fontWeight: 700, cursor: "pointer",
                  background: selectedCategory === c.key ? "#059669" : "#ffffff",
                  color: selectedCategory === c.key ? "#ffffff" : "#334155",
                }}
              >
                {c.label}
              </button>
            ))}
          </div>

          {selectedCategory === "OTHER" ? (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(195px, 1fr))", gap: "0.8rem" }}>
              <div
                onClick={() => {
                  setEditingCartIndex(null);
                  setModalMaster(null);
                  setModalInitialItem({ itemType: "OTHER", qty: 1, rate: 0, taxLabel: "GST-18", taxPercent: 18 });
                  setItemModalOpen(true);
                }}
                style={{ padding: "0.85rem", border: "1px solid #dce3ea", borderRadius: "13px", background: "#f8fafc", cursor: "pointer", display: "flex", flexDirection: "column", justifyContent: "space-between", gap: "0.6rem" }}
              >
                <div>
                  <span style={{ fontSize: "0.68rem", fontWeight: 700, padding: "0.18rem 0.5rem", borderRadius: "6px", background: "#fef3c7", color: "#92400e" }}>MANUAL</span>
                  <div style={{ fontSize: "0.88rem", fontWeight: 700, color: "#0f172a", marginTop: "0.4rem" }}>Custom / Other Item</div>
                  <div style={{ fontSize: "0.76rem", color: "#64748b", marginTop: "0.2rem" }}>Enter description, size, qty, rate & tax manually</div>
                </div>
                <button type="button" className="jf-btn jf-btn-primary jf-btn-sm"><Plus size={14} /> Add Other Item</button>
              </div>
            </div>
          ) : (
            <>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(195px, 1fr))", gap: "0.8rem", alignContent: "start", flex: 1 }}>
                {paginatedMasters.length === 0 ? (
                  <div style={{ gridColumn: "1 / -1", textAlign: "center", padding: "2rem", color: "#64748b", fontSize: "0.85rem" }}>
                    {loadingMasters ? "Loading master items..." : "No items found in this category. Add items in the Master Items tab."}
                  </div>
                ) : (
                  paginatedMasters.map((m) => (
                    <div
                      key={m._id}
                      onClick={() => {
                        setEditingCartIndex(null);
                        setModalMaster(m);
                        setModalInitialItem(null);
                        setItemModalOpen(true);
                      }}
                      style={{ padding: "0.85rem", border: "1px solid #dce3ea", borderRadius: "13px", background: "#f8fafc", cursor: "pointer", display: "flex", flexDirection: "column", justifyContent: "space-between", gap: "0.5rem" }}
                    >
                      <div>
                        <span style={{ fontSize: "0.68rem", fontWeight: 700, padding: "0.18rem 0.5rem", borderRadius: "6px", background: "#dcfce7", color: "#166534" }}>{m.category}</span>
                        <div style={{ fontSize: "0.86rem", fontWeight: 700, color: "#0f172a", marginTop: "0.35rem" }}>{m.name}</div>
                        {(m.size || m.mediaName) && (
                          <div style={{ fontSize: "0.75rem", color: "#64748b", marginTop: "0.15rem" }}>{[m.mediaName, m.size].filter(Boolean).join(" • ")}</div>
                        )}
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "0.25rem" }}>
                        <strong style={{ fontSize: "0.86rem", color: "#059669" }}>{formatInr(m.saleRate || 0)}</strong>
                        <span style={{ fontSize: "0.72rem", color: "#64748b" }}>/ {m.unit || "Nos"}</span>
                      </div>
                    </div>
                  ))
                )}
              </div>
              <div style={{ marginTop: "auto", paddingTop: "0.5rem" }}>
                <Pagination
                  currentPage={catalogPage}
                  totalItems={filteredMasters.length}
                  itemsPerPage={catalogPageSize}
                  onPageChange={setCatalogPage}
                  onItemsPerPageChange={(size) => {
                    setCatalogPageSize(size);
                    setCatalogPage(1);
                  }}
                />
              </div>
            </>
          )}
        </div>

        {/* Right Panel: Clean Job Card Cart & Confirm Order */}
        <div className="jc-cart-panel">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
            <div style={{ display: "inline-flex", alignItems: "center", height: "34px", background: "#f1f5f9", padding: "3px", borderRadius: "9px", border: "1px solid #e2e8f0" }}>
              <span style={{ borderRadius: "6px", height: "100%", padding: "0 0.75rem", fontSize: "0.74rem", fontWeight: 700, background: "#059669", color: "#ffffff", display: "inline-flex", alignItems: "center" }}>
                Job Order
              </span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
              {!isEditMode && (
                <button
                  type="button"
                  onClick={() => setIsCustomerModalOpen(true)}
                  style={{ display: "inline-flex", alignItems: "center", gap: "0.3rem", height: "34px", padding: "0 0.75rem", borderRadius: "999px", border: "1px solid #059669", background: "#ecfdf5", color: "#047857", fontSize: "0.74rem", fontWeight: 700, cursor: "pointer" }}
                >
                  <Plus size={13} /> Add Customer
                </button>
              )}
              <span style={{ display: "inline-flex", alignItems: "center", height: "34px", background: "#059669", color: "#fff", fontSize: "0.74rem", fontWeight: 700, padding: "0 0.75rem", borderRadius: "999px" }}>
                {cart.length} Items
              </span>
            </div>
          </div>

          {/* Search & Select Customer */}
          <div style={{ position: "relative" }} ref={customerDropdownRef}>
            <div style={{ position: "relative" }}>
              <Search size={15} style={{ position: "absolute", left: "0.8rem", top: "50%", transform: "translateY(-50%)", color: "#94a3b8", pointerEvents: "none" }} />
              <input
                type="text"
                className="jf-input"
                style={{ paddingLeft: "2.25rem", height: "40px" }}
                placeholder="Search & select customer (name / phone)..."
                value={customerSearchTerm}
                readOnly={isEditMode}
                disabled={isEditMode}
                onFocus={() => !isEditMode && setIsCustomerDropdownOpen(true)}
                onChange={(e) => {
                  setCustomerSearchTerm(e.target.value);
                  setIsCustomerDropdownOpen(true);
                }}
              />
            </div>
            {isCustomerDropdownOpen && !isEditMode && filteredCustomers.length > 0 && (
              <div style={{ position: "absolute", top: "100%", left: 0, right: 0, zIndex: 50, background: "#ffffff", border: "1px solid #cbd5e1", borderRadius: "10px", marginTop: "4px", maxHeight: "220px", overflowY: "auto", boxShadow: "0 10px 25px rgba(15, 23, 42, 0.12)" }}>
                {filteredCustomers.slice(0, 20).map((c) => (
                  <div
                    key={c._id || c.id}
                    onClick={() => {
                      selectCustomer(c);
                      setIsCustomerDropdownOpen(false);
                    }}
                    style={{ padding: "0.55rem 0.8rem", cursor: "pointer", borderBottom: "1px solid #f1f5f9", fontSize: "0.82rem" }}
                  >
                    <div style={{ fontWeight: 700, color: "#0f172a" }}>{c.name || c.customerName}</div>
                    <div style={{ fontSize: "0.74rem", color: "#64748b" }}>{c.mobile || c.phone || c.customerCode || ""}</div>
                  </div>
                ))}
              </div>
            )}
            {formData.customerId && (
              <div style={{ marginTop: "0.5rem", padding: "0.55rem 0.75rem", background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: "10px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem" }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: "0.8rem", fontWeight: 700, color: "#065f46" }}>
                    {formData.customerName} {formData.customerCode ? `(${formData.customerCode})` : ""}
                  </div>
                  <div style={{ fontSize: "0.73rem", color: "#047857" }}>
                    {[formData.customerPhone, formData.customerEmail].filter(Boolean).join(" • ") || "Selected customer"}
                  </div>
                </div>
                {!isEditMode && (
                  <button
                    type="button"
                    title="Clear customer"
                    onClick={() => {
                      setFormData((prev) => ({ ...prev, customerId: "", customerName: "", customerCode: "", customerPhone: "", customerEmail: "" }));
                      setCustomerSearchTerm("");
                    }}
                    style={{ border: "none", background: "transparent", cursor: "pointer", color: "#047857", padding: "0.2rem" }}
                  >
                    <X size={15} />
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Cart Items */}
          <div style={{ flex: 1, minHeight: "140px", display: "flex", flexDirection: "column", justifyContent: cart.length === 0 ? "center" : "flex-start", gap: "0.45rem", maxHeight: "260px", overflowY: "auto", borderBottom: "1px dashed #cbd5e1", paddingBottom: "0.75rem" }}>
            {cart.length === 0 ? (
              <div style={{ textAlign: "center", color: "#94a3b8", fontSize: "0.84rem", padding: "1.5rem 0.5rem" }}>
                Bill is empty. Click any card on the left to configure and add.
              </div>
            ) : (
              cart.map((it, idx) => (
                <div key={idx} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem", padding: "0.5rem 0.65rem", background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "8px" }}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontSize: "0.8rem", fontWeight: 700, color: "#0f172a", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                      {it.description || it.particular || it.itemType}
                    </div>
                    <div style={{ fontSize: "0.72rem", color: "#64748b" }}>
                      Qty: {it.qty} × {formatInr(it.rate)} = <strong>{formatInr(it.total)}</strong>
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: "0.25rem" }}>
                    <button type="button" onClick={() => { setEditingCartIndex(idx); setModalMaster(null); setModalInitialItem(it); setItemModalOpen(true); }} style={{ border: "none", background: "transparent", cursor: "pointer", color: "#475569", padding: "0.25rem" }}>
                      <Edit2 size={14} />
                    </button>
                    <button type="button" onClick={() => setCart((prev) => prev.filter((_, i) => i !== idx))} style={{ border: "none", background: "transparent", cursor: "pointer", color: "#dc2626", padding: "0.25rem" }}>
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Totals */}
          <div style={{ display: "flex", flexDirection: "column", gap: "0.45rem", fontSize: "0.84rem" }}>
            <div style={{ display: "flex", justifyContent: "space-between", color: "#334155" }}>
              <span>Subtotal (Taxable):</span>
              <strong>{formatInr(cart.reduce((s, it) => s + Number(it.amount || 0), 0))}</strong>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", color: "#334155" }}>
              <span>GST / Taxes:</span>
              <strong>{formatInr(cart.reduce((s, it) => s + Number(it.taxAmount || 0), 0))}</strong>
            </div>
            {formData.priority === "URGENT" && (
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", color: "#334155" }}>
                <span>Urgent Charge (₹):</span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={urgentCharge}
                  onChange={(e) => {
                    const val = e.target.value.replace(/[^0-9.]/g, "");
                    setUrgentCharge(val === "" ? 0 : val);
                  }}
                  style={{ width: "96px", padding: "0.3rem 0.5rem", borderRadius: "8px", border: "1px solid #cbd5e1", textAlign: "right", fontSize: "0.84rem", fontWeight: 600 }}
                />
              </div>
            )}
            {formData.deliveryMethod === "Local Dispatch / Delivery" && (
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", color: "#334155" }}>
                <span>Delivery Charge (₹):</span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={deliveryCharge}
                  onChange={(e) => {
                    const val = e.target.value.replace(/[^0-9.]/g, "");
                    setDeliveryCharge(val === "" ? 0 : val);
                  }}
                  style={{ width: "96px", padding: "0.3rem 0.5rem", borderRadius: "8px", border: "1px solid #cbd5e1", textAlign: "right", fontSize: "0.84rem", fontWeight: 600 }}
                />
              </div>
            )}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", background: "#ecfdf5", border: "1px solid #a7f3d0", borderRadius: "10px", padding: "0.65rem 0.85rem", marginTop: "0.2rem" }}>
              <strong style={{ color: "#065f46", fontSize: "0.95rem" }}>Grand Total</strong>
              <strong style={{ color: "#059669", fontSize: "1.1rem" }}>
                {formatInr(
                  cart.reduce((s, it) => s + Number(it.total || 0), 0) +
                  (formData.priority === "URGENT" ? Number(urgentCharge || 0) : 0) +
                  (formData.deliveryMethod === "Local Dispatch / Delivery" ? Number(deliveryCharge || 0) : 0)
                )}
              </strong>
            </div>
          </div>

          {/* Priority & Delivery Type */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.65rem" }}>
            <div>
              <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "#64748b", marginBottom: "0.3rem", letterSpacing: "0.04em" }}>PRIORITY</div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", background: "#f1f5f9", padding: "3px", borderRadius: "9px", border: "1px solid #e2e8f0" }}>
                {["NORMAL", "URGENT"].map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setFormData((prev) => ({ ...prev, priority: p }))}
                    style={{ border: "none", borderRadius: "6px", padding: "0.4rem 0", fontSize: "0.76rem", fontWeight: 700, cursor: "pointer", background: formData.priority === p ? "#059669" : "transparent", color: formData.priority === p ? "#ffffff" : "#475569" }}
                  >
                    {p === "NORMAL" ? "Normal" : "Urgent"}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "#64748b", marginBottom: "0.3rem", letterSpacing: "0.04em" }}>DELIVERY TYPE</div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", background: "#f1f5f9", padding: "3px", borderRadius: "9px", border: "1px solid #e2e8f0" }}>
                {[
                  { label: "Pickup", val: "Branch Counter Self-Pickup" },
                  { label: "Delivery", val: "Local Dispatch / Delivery" },
                ].map((d) => (
                  <button
                    key={d.label}
                    type="button"
                    onClick={() => setFormData((prev) => ({ ...prev, deliveryMethod: d.val }))}
                    style={{ border: "none", borderRadius: "6px", padding: "0.4rem 0", fontSize: "0.76rem", fontWeight: 700, cursor: "pointer", background: formData.deliveryMethod === d.val ? "#059669" : "transparent", color: formData.deliveryMethod === d.val ? "#ffffff" : "#475569" }}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Deliver By Date */}
          <div>
            <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "#64748b", marginBottom: "0.3rem", letterSpacing: "0.04em" }}>DELIVER BY DATE</div>
            <DateField
              value={formData.targetDueDate || ""}
              onChange={(val) => {
                const v = typeof val === "string" ? val : val?.target?.value || "";
                setFormData((prev) => ({ ...prev, targetDueDate: v }));
              }}
              placeholder="Select Date"
            />
          </div>

          <button
            type="button"
            className="jc-submit-btn"
            onClick={() => handleSubmitJob(false)}
            disabled={loading || editLoading}
          >
            <CheckCircle size={16} /> {loading ? (isEditMode ? "Saving..." : "Creating...") : isEditMode ? "Save & Update Order" : "Save & Confirm Order"}
          </button>
        </div>
      </div>
      )}

      {/* Customer Registration Modal for Quick Customer Add */}
      <CustomerModal
        isOpen={isCustomerModalOpen}
        onClose={() => setIsCustomerModalOpen(false)}
        onSaved={(newCust) => {
          if (newCust) {
            setCustomers((prev) => [newCust, ...prev]);
            selectCustomer(newCust);
          }
        }}
      />
      <JobOrderItemModal
        isOpen={itemModalOpen}
        itemType={modalMaster?.category || modalInitialItem?.itemType || selectedCategory}
        masterItem={modalMaster}
        initialValue={modalInitialItem}
        allMasters={masters}

        onClose={() => {
          setItemModalOpen(false);
          setEditingCartIndex(null);
          setModalMaster(null);
          setModalInitialItem(null);
        }}
        onConfirm={handleSaveCartItem}
      />
    </div>
  );

  if (isModal) {
    return (
      <div className="jf-create-job-modal-wrapper" style={{ padding: 0 }}>
        {formBody}
      </div>
    );
  }

  return (
    <JobFlowLayout
      title={isEditMode ? `Edit Job Order${editJobNo ? ` - ${editJobNo}` : ""}` : isDesigner ? "Create Designer Job Order" : "Create Job Order"}
      actions={
        <div style={{ display: "flex", gap: "0.5rem" }}>
          <button
            type="button"
            className="jf-btn jf-btn-secondary jf-btn-sm"
            onClick={handleCancelClick}
          >
            Cancel
          </button>
          <button
            type="button"
            className="jf-btn jf-btn-primary jf-btn-sm"
            onClick={() => handleSubmitJob(false)}
            disabled={loading || editLoading}
          >
            <CheckCircle size={14} /> {loading ? (isEditMode ? "Saving..." : "Creating...") : isEditMode ? "Save Changes" : isDesigner ? "Create Designer Job" : "Create Job Order"}
          </button>
        </div>
      }
    >
      {formBody}
    </JobFlowLayout>
  );
};

export default CreateJobOrderPage;
