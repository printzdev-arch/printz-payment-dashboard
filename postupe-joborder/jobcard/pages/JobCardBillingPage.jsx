import React, { useState, useEffect, useMemo, useCallback } from "react";
import { createPortal } from "react-dom";
import { useSearchParams } from "react-router-dom";
import {
  ClipboardList,
  History,
  Sliders,
  Search,
  RefreshCw,
  Plus,
  Trash2,
  Edit2,
  Printer,
  ShoppingCart,
  CheckCircle2,
  UserPlus,
  X,
  Eye,
} from "lucide-react";
import { toast } from "react-toastify";
import DataTable from "../../../shared/ui/DataTable/DataTable";
import Pagination from "../../../shared/ui/Pagination";
import BranchSelect from "../../../shared/ui/selects/BranchSelect";
import { DateField } from "../../../shared/ui/selects/CalendarSelect";
import SelectField from "../../../shared/ui/selects/SelectField";
import jobcardApi from "../api/jobcardApi";
import { calculateJobCardTotals, formatInr } from "../utils/jobcardMath";
import { onlyMobile, isMobile, isGstin } from "../../../shared/utils/validation";
import JobCardItemModal from "../components/JobCardItemModal";
import JobCardMasterPanel from "../components/JobCardMasterPanel";
import JobCardReceiptModal from "../components/JobCardReceiptModal";
import JobCardProcessModal from "../components/JobCardProcessModal";
import "../styles/jobcard.css";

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

const PAYMENT_MODES = ["CASH", "UPI", "CARD", "BANK", "CREDIT", "SPLIT"];

export const JobCardBillingPage = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = (searchParams.get("tab") || "").toLowerCase();
  const activeTab =
    tabParam === "history"
      ? "HISTORY"
      : tabParam === "master"
      ? "MASTER"
      : "BILLING";

  const setActiveTab = (tab) => {
    const map = { BILLING: "billing", HISTORY: "history", MASTER: "master" };
    setSearchParams({ tab: map[tab] || "billing" });
  };
  const [nextOrderNo, setNextOrderNo] = useState("...");
  const [masters, setMasters] = useState([]);
  const [loadingMasters, setLoadingMasters] = useState(false);

  // Catalog filters & pagination
  const [selectedCategory, setSelectedCategory] = useState("FLEX");
  const [searchQuery, setSearchQuery] = useState("");
  const [catalogPage, setCatalogPage] = useState(1);
  const [catalogPageSize, setCatalogPageSize] = useState(12);

  // Cart & Customer state (manual + linked customer)
  const [billType, setBillType] = useState("JOB_ORDER");
  const [cart, setCart] = useState([]);
  const [customerId, setCustomerId] = useState(null);
  const [customerName, setCustomerName] = useState("");
  const [customerMobile, setCustomerMobile] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [customerGstin, setCustomerGstin] = useState("");
  const [custSearch, setCustSearch] = useState("");
  const [custResults, setCustResults] = useState([]);
  const [showCustDropdown, setShowCustDropdown] = useState(false);
  const [showAddCustModal, setShowAddCustModal] = useState(false);
  const [newCust, setNewCust] = useState({
    customerType: "INDIVIDUAL",
    name: "",
    mobile: "",
    email: "",
    addressLine1: "",
    city: "",
    state: "",
    postcode: "",
    country: "India",
    gstin: "",
  });
  const [savingCust, setSavingCust] = useState(false);
  const [billDiscount, setBillDiscount] = useState(0);
  const [paymentMode, setPaymentMode] = useState("CASH");
  const [splitPayments, setSplitPayments] = useState({ CASH: 0, UPI: 0, CARD: 0, BANK: 0 });
  const [remarks, setRemarks] = useState("");
  const [priority, setPriority] = useState("NORMAL");
  const [urgentCharge, setUrgentCharge] = useState(0);
  const [deliveryType, setDeliveryType] = useState("PICKUP");
  const [deliverByDate, setDeliverByDate] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Item Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMaster, setModalMaster] = useState(null);
  const [modalItemType, setModalItemType] = useState("FLEX");
  const [editingIndex, setEditingIndex] = useState(null);

  // Receipt Modal state
  const [activeReceipt, setActiveReceipt] = useState(null);
  const [showReceiptModal, setShowReceiptModal] = useState(false);

  // History state
  const [historyList, setHistoryList] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historySearch, setHistorySearch] = useState("");
  const [historyStage, setHistoryStage] = useState("ALL");
  const [selectedProcessJob, setSelectedProcessJob] = useState(null);
  const [showProcessModal, setShowProcessModal] = useState(false);

  const [selectedBranchId, setSelectedBranchId] = useState(
    () => localStorage.getItem("selectedBranchId") || ""
  );
  const currentBranchId = selectedBranchId;

  const loadOrderNo = useCallback(async () => {
    try {
      const res = await jobcardApi.previewOrderNo(currentBranchId);
      setNextOrderNo(res?.orderNo || "Today-001");
    } catch {
      setNextOrderNo("Auto");
    }
  }, [currentBranchId]);

  const loadMasters = useCallback(async () => {
    setLoadingMasters(true);
    try {
      const data = await jobcardApi.listMasters();
      setMasters(Array.isArray(data) ? data : []);
    } catch {
      toast.error("Failed to load Job Card masters");
    } finally {
      setLoadingMasters(false);
    }
  }, []);

  const loadHistory = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const res = await jobcardApi.listJobCards({
        branchId: currentBranchId || undefined,
        search: historySearch || undefined,
        stage: historyStage !== "ALL" ? historyStage : undefined,
      });
      setHistoryList(res?.items || []);
    } catch {
      toast.error("Failed to load Job Card history");
    } finally {
      setLoadingHistory(false);
    }
  }, [currentBranchId, historySearch, historyStage]);

  useEffect(() => {
    loadOrderNo();
    loadMasters();
  }, [loadOrderNo, loadMasters]);

  useEffect(() => {
    if (activeTab === "HISTORY") {
      loadHistory();
    }
  }, [activeTab, loadHistory]);

  useEffect(() => {
    const q = custSearch.trim();
    if (!q) {
      setCustResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const list = await jobcardApi.searchCustomers(q);
        setCustResults(list);
      } catch {
        setCustResults([]);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [custSearch]);

  const handleSelectCustomer = (c) => {
    setCustomerId(c._id || c.id || null);
    setCustomerName(c.name || c.customerName || "");
    setCustomerMobile(onlyMobile(c.mobile || c.phone || ""));
    setCustomerEmail(c.email || c.customerEmail || "");
    setCustomerGstin(c.gstin || "");
    setCustSearch("");
    setShowCustDropdown(false);
  };

  const handleCreateCustomer = async (e) => {
    e.preventDefault();
    if (!newCust.name.trim()) {
      toast.warning("Customer name is required");
      return;
    }
    if (!isMobile(newCust.mobile)) {
      toast.warning("Please enter a valid 10-digit mobile number");
      return;
    }
    setSavingCust(true);
    try {
      const created = await jobcardApi.createCustomer({
        customerType: newCust.customerType,
        name: newCust.name.trim(),
        mobile: newCust.mobile.trim(),
        email: newCust.email.trim(),
        address: [newCust.addressLine1, newCust.city, newCust.state, newCust.postcode, newCust.country]
          .filter(Boolean)
          .join(", "),
        gstin: newCust.gstin.trim(),
        branchId: currentBranchId || undefined,
      });
      toast.success("Customer added!");
      handleSelectCustomer(created || newCust);
      setNewCust({
        customerType: "INDIVIDUAL",
        name: "",
        mobile: "",
        email: "",
        addressLine1: "",
        city: "",
        state: "",
        postcode: "",
        country: "India",
        gstin: "",
      });
      setShowAddCustModal(false);
    } catch (err) {
      toast.error(err?.response?.data?.message || "Failed to add customer");
    } finally {
      setSavingCust(false);
    }
  };

  const filteredCards = useMemo(() => {
    if (selectedCategory === "OTHER") return [];
    const q = searchQuery.trim().toLowerCase();
    return masters
      .filter((m) => m.category === selectedCategory)
      .filter(
        (m) =>
          !q ||
          (m.name || "").toLowerCase().includes(q) ||
          (m.mediaName || "").toLowerCase().includes(q) ||
          (m.subCategory || "").toLowerCase().includes(q) ||
          (m.size || "").toLowerCase().includes(q) ||
          (m.itemCode || "").toLowerCase().includes(q)
      );
  }, [masters, selectedCategory, searchQuery]);

  useEffect(() => {
    setCatalogPage(1);
  }, [selectedCategory, searchQuery]);

  const totals = useMemo(
    () => calculateJobCardTotals(cart, billDiscount, priority === "URGENT" ? urgentCharge : 0),
    [cart, billDiscount, priority, urgentCharge]
  );

  const handleCardClick = (master) => {
    setEditingIndex(null);
    setModalItemType(selectedCategory);
    setModalMaster(master);
    setModalOpen(true);
  };

  const handleAddOtherClick = () => {
    setEditingIndex(null);
    setModalItemType("OTHER");
    setModalMaster(null);
    setModalOpen(true);
  };

  const handleEditCartItem = (idx) => {
    const item = cart[idx];
    setEditingIndex(idx);
    setModalItemType(item.itemType);
    setModalMaster(null);
    setModalOpen(true);
  };

  const handleConfirmModal = (computedItem) => {
    setCart((prev) => {
      if (editingIndex !== null && prev[editingIndex]) {
        const next = [...prev];
        next[editingIndex] = computedItem;
        return next;
      }
      return [...prev, computedItem];
    });
    setModalOpen(false);
    setEditingIndex(null);
  };

  const handleRemoveCartItem = (idx) => {
    setCart((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSaveJobCard = async () => {
    if (!selectedBranchId) {
      toast.warning("Please select a Branch");
      return;
    }
    if (!customerName.trim()) {
      toast.warning("Please enter Customer Name");
      return;
    }
    if (!isMobile(customerMobile)) {
      toast.warning("Please enter a valid 10-digit mobile number");
      return;
    }
    if (customerGstin.trim() && !isGstin(customerGstin)) {
      toast.warning("Please enter a valid 15-character GSTIN");
      return;
    }
    if (cart.length === 0) {
      toast.warning("Please add at least one item to the Job Card bill");
      return;
    }

    const splitArray =
      paymentMode === "SPLIT"
        ? Object.entries(splitPayments)
            .filter(([, amt]) => Number(amt) > 0)
            .map(([mode, amount]) => ({ mode, amount: Number(amount) }))
        : [];

    setSubmitting(true);
    try {
      const created = await jobcardApi.createJobCard({
        branchId: currentBranchId || null,
        customerId: customerId || null,
        customerSnapshot: {
          name: customerName.trim(),
          mobile: customerMobile.trim(),
          email: customerEmail.trim(),
          gstin: customerGstin.trim(),
        },
        items: cart,
        discountAmount: Number(billDiscount || 0),
        paymentMode,
        splitPayments: splitArray,
        remarks: remarks.trim(),
        priority,
        urgentCharge: priority === "URGENT" ? Number(urgentCharge || 0) : 0,
        deliveryType,
        deliverByDate: deliverByDate || null,
      });

      toast.success(`Job Card ${created.orderNo} saved & confirmed!`);

      // Reset bill for next customer
      setCart([]);
      setCustomerId(null);
      setCustomerName("");
      setCustomerMobile("");
      setCustomerEmail("");
      setCustomerGstin("");
      setBillDiscount(0);
      setUrgentCharge(0);
      setPriority("NORMAL");
      setDeliverByDate("");
      setRemarks("");
      setSplitPayments({ CASH: 0, UPI: 0, CARD: 0, BANK: 0 });
      loadOrderNo();
    } catch (err) {
      toast.error(err?.response?.data?.message || "Failed to create Job Card");
    } finally {
      setSubmitting(false);
    }
  };

  return (
      <div className="jc-wrapper" style={{ padding: "0.75rem 1rem" }}>
        {/* TAB 1: POS-STYLE BILLING */}
        {activeTab === "BILLING" && (
          <div className="jc-billing-grid">
            {/* Left Catalog Panel */}
            <div className="jc-catalog-panel">
              <div className="jc-search-row" style={{ flexWrap: "wrap" }}>
                <div className="jc-order-badge" style={{ whiteSpace: "nowrap" }}>
                  <span>Order No:</span>
                  <span>{nextOrderNo}</span>
                </div>
                <div style={{ minWidth: "190px", display: "flex", alignItems: "center", gap: "0.35rem" }}>
                  <BranchSelect
                    value={selectedBranchId}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSelectedBranchId(val);
                      if (val) localStorage.setItem("selectedBranchId", val);
                    }}
                  />
                  {!selectedBranchId && (
                    <span title="Branch is required" style={{ color: "#dc2626", fontWeight: 800, fontSize: "1rem" }}>*</span>
                  )}
                </div>
                <div className="jc-search-box">
                  <Search size={16} className="jc-search-icon" />
                  <input
                    className="jc-input jc-search-input"
                    placeholder={`Search ${selectedCategory === "FLEX" ? "wfp" : selectedCategory.toLowerCase()} items...`}
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                </div>
                <button
                  type="button"
                  title="Refresh"
                  aria-label="Refresh"
                  onClick={loadMasters}
                  style={{
                    width: "40px",
                    height: "40px",
                    borderRadius: "9px",
                    border: "1px solid #cbd5e1",
                    background: "#ffffff",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    cursor: "pointer",
                  }}
                >
                  <RefreshCw size={16} className={loadingMasters ? "animate-spin" : ""} />
                </button>
              </div>

              <div className="jc-cat-pills">
                {BILLING_CATEGORIES.map((c) => (
                  <button
                    key={c.key}
                    type="button"
                    className={`jc-cat-pill ${selectedCategory === c.key ? "active" : ""}`}
                    onClick={() => setSelectedCategory(c.key)}
                  >
                    {c.label}
                  </button>
                ))}
              </div>

              {selectedCategory === "OTHER" ? (
                <div className="jc-cards-grid">
                  <div className="jc-item-card" onClick={handleAddOtherClick}>
                    <div>
                      <span className="jc-item-badge">MANUAL</span>
                      <div className="jc-item-title" style={{ marginTop: "0.4rem" }}>
                        Custom / Other Item
                      </div>
                      <div className="jc-item-meta">
                        Enter description, size, qty, rate & tax manually
                      </div>
                    </div>
                    <button type="button" className="jc-add-btn">
                      <Plus size={15} /> Add Other Item
                    </button>
                  </div>
                </div>
              ) : filteredCards.length === 0 ? (
                <div style={{ textAlign: "center", padding: "2.5rem 1rem", color: "#64748b" }}>
                  <p style={{ margin: "0 0 0.75rem" }}>
                    No <strong>{selectedCategory}</strong> master items found.
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab("MASTER")}
                    style={{
                      padding: "0.5rem 1rem",
                      borderRadius: "8px",
                      border: "1px solid #059669",
                      background: "#ecfdf5",
                      color: "#047857",
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    Go to Master Control to Import / Add
                  </button>
                </div>
              ) : (
                <>
                  <div className="jc-cards-grid">
                    {filteredCards
                      .slice((catalogPage - 1) * catalogPageSize, catalogPage * catalogPageSize)
                      .map((m) => (
                      <div key={m._id} className="jc-item-card" onClick={() => handleCardClick(m)}>
                        <div>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.25rem" }}>
                            <span className="jc-item-badge">{m.category === "FLEX" ? "WFP" : m.category === "GENERAL" ? "GIFTING" : m.category}</span>
                            {m.itemCode && (
                              <span style={{ fontSize: "0.7rem", color: "#64748b", fontWeight: 600 }}>
                                {m.itemCode}
                              </span>
                            )}
                          </div>
                          <div className="jc-item-title" style={{ marginTop: "0.35rem" }}>
                            {m.name}
                          </div>
                          {(m.mediaName || m.subCategory || m.size) && (
                            <div className="jc-item-meta">
                              {[m.mediaName !== m.name ? m.mediaName : "", m.subCategory, m.size]
                                .filter(Boolean)
                                .join(" • ")}
                            </div>
                          )}
                        </div>

                        <div style={{ display: "flex", flexDirection: "column", gap: "0.45rem" }}>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                            <span className="jc-item-price">{formatInr(m.saleRate)}</span>
                            <span className="jc-item-meta">per {m.unit || "Nos"}</span>
                          </div>
                          <button type="button" className="jc-add-btn">
                            <Plus size={14} /> Add Line
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div style={{ marginTop: "auto", paddingTop: "0.85rem" }}>
                    <Pagination
                      currentPage={catalogPage}
                      totalItems={filteredCards.length}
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

            {/* Right Cart / Current Bill Panel */}
            <div className="jc-cart-panel">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
                <div style={{ display: "inline-flex", alignItems: "center", height: "34px", background: "#f1f5f9", padding: "3px", borderRadius: "9px", border: "1px solid #e2e8f0" }}>
                  {[
                    { key: "JOB_ORDER", label: "Job Order" },
                    { key: "SALES_ORDER", label: "Sales Order" },
                  ].map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setBillType(opt.key)}
                      style={{
                        border: "none",
                        borderRadius: "6px",
                        height: "100%",
                        padding: "0 0.65rem",
                        fontSize: "0.74rem",
                        fontWeight: 700,
                        cursor: "pointer",
                        background: billType === opt.key ? "#059669" : "transparent",
                        color: billType === opt.key ? "#ffffff" : "#475569",
                        transition: "all 0.15s ease",
                      }}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
                  <button
                    type="button"
                    onClick={() => setShowAddCustModal(true)}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "0.3rem",
                      height: "34px",
                      padding: "0 0.7rem",
                      borderRadius: "999px",
                      border: "1px solid #059669",
                      background: "#ecfdf5",
                      color: "#047857",
                      fontSize: "0.74rem",
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    <UserPlus size={13} /> Add Customer
                  </button>
                  <span style={{ display: "inline-flex", alignItems: "center", height: "34px", background: "#059669", color: "#fff", fontSize: "0.74rem", fontWeight: 700, padding: "0 0.7rem", borderRadius: "999px" }}>
                    {cart.length} Items
                  </span>
                </div>
              </div>

              {/* Search & Select Existing Customer */}
              <div style={{ position: "relative" }}>
                <div className="jc-search-box">
                  <Search size={15} className="jc-search-icon" />
                  <input
                    className="jc-input jc-search-input"
                    placeholder="Search & select customer (name / phone)..."
                    value={custSearch}
                    onFocus={() => setShowCustDropdown(true)}
                    onBlur={() => setTimeout(() => setShowCustDropdown(false), 180)}
                    onChange={(e) => {
                      setCustSearch(e.target.value);
                      setShowCustDropdown(true);
                    }}
                  />
                </div>
                {showCustDropdown && custResults.length > 0 && (
                  <div
                    style={{
                      position: "absolute",
                      top: "100%",
                      left: 0,
                      right: 0,
                      zIndex: 50,
                      background: "#ffffff",
                      border: "1px solid #cbd5e1",
                      borderRadius: "10px",
                      marginTop: "0.25rem",
                      maxHeight: "200px",
                      overflowY: "auto",
                      boxShadow: "0 10px 24px rgba(15, 23, 42, 0.12)",
                    }}
                  >
                    {custResults.map((c) => (
                      <div
                        key={c._id || c.id}
                        onMouseDown={() => handleSelectCustomer(c)}
                        style={{
                          padding: "0.5rem 0.75rem",
                          cursor: "pointer",
                          borderBottom: "1px solid #f1f5f9",
                          fontSize: "0.82rem",
                        }}
                      >
                        <div style={{ fontWeight: 700, color: "#0f172a" }}>{c.name || c.customerName}</div>
                        <div style={{ fontSize: "0.74rem", color: "#64748b" }}>
                          {c.mobile || c.phone || ""} {c.gstin ? `• ${c.gstin}` : ""}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Selected Customer Details (shown only after selecting or adding a customer) */}
              {(customerName || customerMobile) && (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "0.75rem",
                    padding: "0.65rem 0.85rem",
                    background: "#f0fdf4",
                    border: "1px solid #bbf7d0",
                    borderRadius: "10px",
                    fontSize: "0.84rem",
                  }}
                >
                  <div style={{ display: "flex", flexDirection: "column", gap: "0.15rem" }}>
                    <div style={{ fontWeight: 700, color: "#0f172a" }}>{customerName}</div>
                    <div style={{ fontSize: "0.78rem", color: "#0f172a", fontWeight: 500 }}>
                      {customerMobile}
                      {customerEmail ? ` • ${customerEmail}` : ""}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setCustomerId("");
                      setCustomerName("");
                      setCustomerMobile("");
                      setCustomerEmail("");
                      setCustSearch("");
                    }}
                    style={{
                      background: "none",
                      border: "none",
                      color: "#0f172a",
                      cursor: "pointer",
                      fontSize: "0.75rem",
                      fontWeight: 600,
                    }}
                  >
                    Clear
                  </button>
                </div>
              )}

              {/* Cart Items */}
              <div className="jc-cart-list">
                {cart.length === 0 ? (
                  <div style={{ textAlign: "center", padding: "1.75rem 0.75rem", color: "#94a3b8", fontSize: "0.84rem" }}>
                    Bill is empty. Click any card on the left to configure and add.
                  </div>
                ) : (
                  cart.map((it, idx) => (
                    <div key={idx} className="jc-cart-row">
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontWeight: 700, fontSize: "0.84rem", color: "#0f172a" }}>
                          [{it.itemType === "FLEX" ? "WFP" : it.itemType === "GENERAL" ? "GIFTING" : it.itemType}] {it.particular || it.mediaType || it.description}
                        </div>
                        <div style={{ fontSize: "0.74rem", color: "#64748b" }}>
                          {it.itemType === "FLEX"
                            ? `${it.widthFeet}ft × ${it.heightFeet}ft (${it.areaFeet} sq.ft) × Qty ${it.qty}`
                            : `Qty: ${it.qty} ${it.unit}${it.size ? ` • ${it.size}` : ""}`}
                        </div>
                        {(it.designCharge > 0 || it.otherCharge > 0) && (
                          <div style={{ fontSize: "0.72rem", color: "#047857" }}>
                            Design: {formatInr(it.designCharge)} | Other: {formatInr(it.otherCharge)}
                          </div>
                        )}
                      </div>
                      <div style={{ textAlign: "right" }}>
                        <div style={{ fontWeight: 800, fontSize: "0.88rem", color: "#047857" }}>
                          {formatInr(it.total)}
                        </div>
                        <div style={{ display: "flex", gap: "0.3rem", justifyContent: "flex-end", marginTop: "0.25rem" }}>
                          <button
                            type="button"
                            onClick={() => handleEditCartItem(idx)}
                            style={{ border: "none", background: "#eff6ff", color: "#1d4ed8", borderRadius: "5px", padding: "0.2rem 0.35rem", cursor: "pointer" }}
                          >
                            <Edit2 size={12} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveCartItem(idx)}
                            style={{ border: "none", background: "#fef2f2", color: "#dc2626", borderRadius: "5px", padding: "0.2rem 0.35rem", cursor: "pointer" }}
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Totals */}
              <div className="jc-summary-box">
                <div className="jc-summary-row">
                  <span>Subtotal (Taxable):</span>
                  <strong>{formatInr(totals.subtotal)}</strong>
                </div>
                <div className="jc-summary-row">
                  <span>Discount (₹):</span>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    className="jc-input"
                    style={{ width: "100px", textAlign: "right", padding: "0.3rem 0.5rem" }}
                    value={billDiscount}
                    onChange={(e) => setBillDiscount(e.target.value)}
                  />
                </div>
                {priority === "URGENT" && (
                  <div className="jc-summary-row">
                    <span style={{ color: "#dc2626", fontWeight: 600 }}>Urgent Charge (₹):</span>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      className="jc-input"
                      style={{ width: "100px", textAlign: "right", padding: "0.3rem 0.5rem" }}
                      value={urgentCharge}
                      onChange={(e) => setUrgentCharge(e.target.value)}
                    />
                  </div>
                )}
                <div className="jc-summary-row">
                  <span>GST / Taxes:</span>
                  <strong>{formatInr(totals.taxAmount)}</strong>
                </div>
                <div className="jc-grand-total">
                  <span>Grand Total</span>
                  <span>{formatInr(totals.grandTotal)}</span>
                </div>
              </div>

              {/* Priority & Delivery Type */}
              <div className="jc-customer-grid">
                <div>
                  <div style={{ fontSize: "0.72rem", fontWeight: 700, color: "#64748b", marginBottom: "0.3rem" }}>
                    PRIORITY
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", background: "#f1f5f9", padding: "3px", borderRadius: "9px", border: "1px solid #e2e8f0", height: "36px" }}>
                    {["NORMAL", "URGENT"].map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setPriority(p)}
                        style={{
                          border: "none",
                          borderRadius: "6px",
                          fontSize: "0.74rem",
                          fontWeight: 700,
                          cursor: "pointer",
                          background: priority === p ? (p === "URGENT" ? "#dc2626" : "#059669") : "transparent",
                          color: priority === p ? "#ffffff" : "#475569",
                        }}
                      >
                        {p === "NORMAL" ? "Normal" : "Urgent"}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: "0.72rem", fontWeight: 700, color: "#64748b", marginBottom: "0.3rem" }}>
                    DELIVERY TYPE
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", background: "#f1f5f9", padding: "3px", borderRadius: "9px", border: "1px solid #e2e8f0", height: "36px" }}>
                    {["PICKUP", "DELIVERY"].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setDeliveryType(d)}
                        style={{
                          border: "none",
                          borderRadius: "6px",
                          fontSize: "0.74rem",
                          fontWeight: 700,
                          cursor: "pointer",
                          background: deliveryType === d ? "#059669" : "transparent",
                          color: deliveryType === d ? "#ffffff" : "#475569",
                        }}
                      >
                        {d === "PICKUP" ? "Pickup" : "Delivery"}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Deliver By Date */}
              <div>
                <div style={{ fontSize: "0.72rem", fontWeight: 700, color: "#64748b", marginBottom: "0.3rem" }}>
                  DELIVER BY DATE
                </div>
                <DateField
                  value={deliverByDate}
                  onChange={(e) => setDeliverByDate(e.target.value)}
                />
              </div>

              <button
                type="button"
                className="jc-primary-btn"
                disabled={submitting || cart.length === 0}
                onClick={handleSaveJobCard}
              >
                <CheckCircle2 size={18} />
                {submitting ? "Saving Order..." : "Save & Confirm Order"}
              </button>
            </div>
          </div>
        )}

        {/* TAB 2: HISTORY */}
        {activeTab === "HISTORY" && (
          <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
            <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "0.75rem", alignItems: "center" }}>
              <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap", alignItems: "center", flex: 1 }}>
                <div style={{ minWidth: "190px", display: "flex", alignItems: "center", gap: "0.35rem" }}>
                  <BranchSelect
                    value={selectedBranchId}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSelectedBranchId(val);
                      if (val) localStorage.setItem("selectedBranchId", val);
                    }}
                  />
                  {!selectedBranchId && (
                    <span title="Branch is required" style={{ color: "#dc2626", fontWeight: 800, fontSize: "1rem" }}>*</span>
                  )}
                </div>
                <div className="jc-search-box" style={{ maxWidth: "380px", flex: 1 }}>
                  <Search size={16} className="jc-search-icon" />
                  <input
                    className="jc-input jc-search-input"
                    placeholder="Search by job number, customer, or title..."
                    value={historySearch}
                    onChange={(e) => setHistorySearch(e.target.value)}
                  />
                </div>
                <div style={{ minWidth: "170px" }}>
                  <SelectField
                    value={historyStage}
                    onChange={(e) => setHistoryStage(e.target.value)}
                    options={[
                      { value: "", label: "All Stages" },
                      { value: "ESTIMATION", label: "Estimation" },
                      { value: "ESTIMATE_APPROVAL", label: "Estimate Approval" },
                      { value: "DESIGN", label: "Design" },
                      { value: "DESIGN_APPROVAL", label: "Design Approval" },
                      { value: "PRODUCTION_PLANNING", label: "Production Planning" },
                      { value: "PRINTING", label: "Printing" },
                      { value: "QC", label: "Quality Control" },
                      { value: "PACKING", label: "Packing" },
                      { value: "DELIVERY_DISPATCH", label: "Delivery / Pickup" },
                      { value: "COMPLETED", label: "Completed" },
                    ]}
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab("BILLING")}
                style={{
                  padding: "0.55rem 1rem",
                  borderRadius: "8px",
                  border: "none",
                  background: "#00985c",
                  color: "#fff",
                  cursor: "pointer",
                  fontWeight: 600,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.4rem",
                }}
              >
                <Plus size={16} /> Create Job Card
              </button>
            </div>

            <DataTable
              mobileCards
              searchable={false}
              loading={loadingHistory}
              emptyMessage="No job cards found matching criteria."
              pageSize={10}
              data={historyList}
              columns={[
                {
                  key: "jobNo",
                  label: "JOB NO",
                  render: (jc) => {
                    const jType = jc.jobType || "PRINT_ONLY";
                    const typeBadge =
                      jType === "PRINT_AND_DESIGN"
                        ? { label: "PRINT & DESIGN", bg: "#ecfdf5", color: "#059669", border: "#a7f3d0" }
                        : jType === "DESIGN_ONLY"
                        ? { label: "DESIGN ONLY", bg: "#eff6ff", color: "#2563eb", border: "#bfdbfe" }
                        : { label: "PRINT ONLY", bg: "#faf5ff", color: "#7c3aed", border: "#e9d5ff" };
                    return (
                      <div style={{ display: "flex", flexDirection: "column", gap: "0.25rem", alignItems: "flex-start" }}>
                        <span style={{ fontWeight: 700, color: "#0f172a" }}>{jc.jobNo || jc.orderNo}</span>
                        <span
                          style={{
                            fontSize: "0.68rem",
                            fontWeight: 700,
                            padding: "0.15rem 0.45rem",
                            borderRadius: "999px",
                            background: typeBadge.bg,
                            color: typeBadge.color,
                            border: `1px solid ${typeBadge.border}`,
                          }}
                        >
                          {typeBadge.label}
                        </span>
                      </div>
                    );
                  },
                },
                {
                  key: "customer",
                  label: "CUSTOMER",
                  render: (jc) => (
                    <span style={{ fontWeight: 500, color: "#1e293b" }}>
                      {jc.customerSnapshot?.name || "—"}
                    </span>
                  ),
                },
                {
                  key: "productName",
                  label: "PRODUCT NAME",
                  render: (jc) => {
                    const it = jc.items?.[0];
                    const first = it?.particular || it?.mediaType || it?.description || it?.itemType || it?.productName || "—";
                    const extra = (jc.items?.length || 0) > 1 ? ` +${jc.items.length - 1} more` : "";
                    return (
                      <span style={{ fontWeight: 500, color: "#1e293b" }}>
                        {first}
                        {extra}
                      </span>
                    );
                  },
                },
                {
                  key: "qty",
                  label: "QTY",
                  render: (jc) => {
                    const totalQty = (jc.items || []).reduce((acc, it) => acc + (Number(it.qty ?? it.quantity ?? 0)), 0);
                    return <span style={{ fontWeight: 600 }}>{totalQty.toLocaleString("en-IN")}</span>;
                  },
                },
                {
                  key: "dueDate",
                  label: "DUE DATE",
                  render: (jc) => {
                    const d = jc.deliverByDate || jc.orderDate || jc.createdAt;
                    return d ? new Date(d).toLocaleDateString("en-US") : "—";
                  },
                },
                {
                  key: "priority",
                  label: "PRIORITY",
                  render: (jc) => {
                    const isUrgent = jc.priority === "URGENT";
                    return (
                      <span
                        style={{
                          fontSize: "0.75rem",
                          fontWeight: 600,
                          padding: "0.2rem 0.55rem",
                          borderRadius: "999px",
                          background: isUrgent ? "#fef2f2" : "#f1f5f9",
                          color: isUrgent ? "#dc2626" : "#475569",
                        }}
                      >
                        {isUrgent ? "Urgent" : "Normal"}
                      </span>
                    );
                  },
                },
                {
                  key: "stage",
                  label: "STAGE",
                  render: (jc) => (
                    <span
                      style={{
                        fontSize: "0.72rem",
                        fontWeight: 700,
                        padding: "0.25rem 0.6rem",
                        borderRadius: "6px",
                        background: "#ecfdf5",
                        color: "#059669",
                        border: "1px solid #a7f3d0",
                      }}
                    >
                      {jc.currentStage || "ESTIMATION"}
                    </span>
                  ),
                },
                {
                  key: "actions",
                  label: "ACTIONS",
                  align: "right",
                  render: (jc) => (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedProcessJob(jc);
                        setShowProcessModal(true);
                      }}
                      style={{
                        border: "none",
                        background: "#00985c",
                        color: "#ffffff",
                        padding: "0.4rem 0.8rem",
                        borderRadius: "6px",
                        fontWeight: 600,
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "0.35rem",
                        cursor: "pointer",
                      }}
                    >
                      <Eye size={14} /> Details
                    </button>
                  ),
                },
              ]}
            />
          </div>
        )}

        {/* TAB 3: MASTER CONTROL */}
        {activeTab === "MASTER" && (
          <JobCardMasterPanel masters={masters} onRefresh={loadMasters} />
        )}

        {/* Item Configuration Modal */}
        <JobCardItemModal
          isOpen={modalOpen}
          onClose={() => {
            setModalOpen(false);
            setEditingIndex(null);
          }}
          onConfirm={handleConfirmModal}
          itemType={modalItemType}
          masterItem={modalMaster}
          initialValue={editingIndex !== null ? cart[editingIndex] : null}
          allMasters={masters}
        />

        {/* POS-Style Payment Slip Modal */}
        <JobCardReceiptModal
          isOpen={showReceiptModal}
          onClose={() => setShowReceiptModal(false)}
          jobCard={activeReceipt}
        />

        {/* Process Details Modal (JobType-aware stepper) */}
        <JobCardProcessModal
          isOpen={showProcessModal}
          onClose={() => setShowProcessModal(false)}
          jobCard={selectedProcessJob}
          onOpenSlip={(jc) => {
            setShowProcessModal(false);
            setActiveReceipt(jc);
            setShowReceiptModal(true);
          }}
        />

        {/* Register Customer Information Modal */}
        {showAddCustModal &&
          createPortal(
            <div className="jc-modal-overlay" onClick={() => setShowAddCustModal(false)}>
              <form className="jc-modal-card" style={{ maxWidth: "780px" }} onClick={(e) => e.stopPropagation()} onSubmit={handleCreateCustomer}>
                <div className="jc-modal-header">
                  <strong style={{ fontSize: "1.05rem", color: "#0f172a" }}>Register Customer Information</strong>
                  <button type="button" onClick={() => setShowAddCustModal(false)} style={{ border: "1px solid #e2e8f0", background: "#ffffff", borderRadius: "8px", padding: "0.35rem", cursor: "pointer" }}>
                    <X size={16} />
                  </button>
                </div>
                <div className="jc-modal-body" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: "1rem" }}>
                  {/* Left: Basic Information */}
                  <div style={{ border: "1px solid #d1fae5", borderRadius: "12px", padding: "1rem", display: "flex", flexDirection: "column", gap: "0.75rem", background: "#ffffff" }}>
                    <div style={{ fontWeight: 800, fontSize: "0.9rem", color: "#0f172a", borderLeft: "3px solid #10b981", paddingLeft: "0.5rem" }}>
                      Basic Information
                    </div>
                    <div className="jc-field">
                      <label>Customer Source</label>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", background: "#f1f5f9", padding: "0.2rem", borderRadius: "9px", gap: "0.2rem" }}>
                        {["INDIVIDUAL", "COMPANY"].map((t) => (
                          <button
                            key={t}
                            type="button"
                            onClick={() => setNewCust({ ...newCust, customerType: t })}
                            style={{
                              border: "none",
                              borderRadius: "7px",
                              padding: "0.4rem",
                              fontSize: "0.8rem",
                              fontWeight: 700,
                              cursor: "pointer",
                              background: newCust.customerType === t ? "#ffffff" : "transparent",
                              color: newCust.customerType === t ? "#1d4ed8" : "#475569",
                              boxShadow: newCust.customerType === t ? "0 1px 3px rgba(0,0,0,0.08)" : "none",
                            }}
                          >
                            {t === "INDIVIDUAL" ? "Individual" : "Company"}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="jc-field">
                      <label>Customer Name *</label>
                      <input className="jc-input" placeholder="e.g. John Tan" required value={newCust.name} onChange={(e) => setNewCust({ ...newCust, name: e.target.value })} />
                    </div>
                    <div className="jc-field">
                      <label>Phone Number *</label>
                      <input type="tel" inputMode="numeric" maxLength={10} className="jc-input" placeholder="e.g. 9876543210" required value={newCust.mobile} onChange={(e) => setNewCust({ ...newCust, mobile: onlyMobile(e.target.value) })} />
                    </div>
                    <div className="jc-field">
                      <label>Email</label>
                      <input type="email" className="jc-input" placeholder="john.tan@email.com" value={newCust.email} onChange={(e) => setNewCust({ ...newCust, email: e.target.value })} />
                    </div>
                  </div>

                  {/* Right: Address & Additional Information */}
                  <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
                    <div style={{ border: "1px solid #d1fae5", borderRadius: "12px", padding: "1rem", display: "flex", flexDirection: "column", gap: "0.65rem", background: "#ffffff" }}>
                      <div style={{ fontWeight: 800, fontSize: "0.9rem", color: "#0f172a", borderLeft: "3px solid #10b981", paddingLeft: "0.5rem" }}>
                        Address Information
                      </div>
                      <div className="jc-field">
                        <label>Address Line 1</label>
                        <input className="jc-input" placeholder="12, MG Road" value={newCust.addressLine1} onChange={(e) => setNewCust({ ...newCust, addressLine1: e.target.value })} />
                      </div>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.55rem" }}>
                        <div className="jc-field">
                          <label>City</label>
                          <input className="jc-input" placeholder="Bengaluru" value={newCust.city} onChange={(e) => setNewCust({ ...newCust, city: e.target.value })} />
                        </div>
                        <div className="jc-field">
                          <label>State</label>
                          <input className="jc-input" placeholder="Karnataka" value={newCust.state} onChange={(e) => setNewCust({ ...newCust, state: e.target.value })} />
                        </div>
                        <div className="jc-field">
                          <label>Postcode</label>
                          <input className="jc-input" placeholder="560001" value={newCust.postcode} onChange={(e) => setNewCust({ ...newCust, postcode: e.target.value })} />
                        </div>
                        <div className="jc-field">
                          <label>Country</label>
                          <input className="jc-input" value={newCust.country} onChange={(e) => setNewCust({ ...newCust, country: e.target.value })} />
                        </div>
                      </div>
                    </div>

                    <div style={{ border: "1px solid #d1fae5", borderRadius: "12px", padding: "1rem", display: "flex", flexDirection: "column", gap: "0.65rem", background: "#ffffff" }}>
                      <div style={{ fontWeight: 800, fontSize: "0.9rem", color: "#0f172a", borderLeft: "3px solid #10b981", paddingLeft: "0.5rem" }}>
                        Additional Information
                      </div>
                      <div className="jc-field">
                        <label>GSTIN / Tax No</label>
                        <input maxLength={15} className="jc-input" placeholder="123456789012" value={newCust.gstin} onChange={(e) => setNewCust({ ...newCust, gstin: e.target.value.toUpperCase() })} />
                      </div>
                    </div>
                  </div>
                </div>
                <div className="jc-modal-footer" style={{ justifyContent: "flex-end" }}>
                  <button type="button" onClick={() => setShowAddCustModal(false)} style={{ padding: "0.48rem 1rem", borderRadius: "8px", border: "1px solid #cbd5e1", background: "#fff", fontWeight: 600, cursor: "pointer" }}>
                    Cancel
                  </button>
                  <button type="submit" disabled={savingCust} style={{ padding: "0.48rem 1.15rem", borderRadius: "8px", border: "none", background: "#059669", color: "#fff", fontWeight: 700, cursor: "pointer" }}>
                    {savingCust ? "Saving..." : "Save Customer"}
                  </button>
                </div>
              </form>
            </div>,
            document.body
          )}
      </div>
  );
};

export default JobCardBillingPage;
