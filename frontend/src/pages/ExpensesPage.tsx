import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  Banknote,
  Calculator,
  CheckCircle2,
  Coins,
  FileText,
  Pencil,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  UserCheck,
  Wallet,
  X,
} from 'lucide-react';
import { api, ApiError } from '../api/client';
import type {
  BudgetCategory,
  CashFlowSummary,
  ExpenseVoucher,
  ExpenseVoucherCreatePayload,
  ExpenseVoucherUpdatePayload,
  FundEntry,
  FundEntryCreatePayload,
  FundEntryUpdatePayload,
  WorkingCommitteeMember,
} from '../types';
import { CustomSelect } from '../components/ui/CustomSelect';
import { EmptyState } from '../components/ui/EmptyState';
import { Spinner } from '../components/ui/Spinner';
import { Modal } from '../components/ui/Modal';
import { ConfirmModal } from '../components/ui/ConfirmModal';
import { useToast } from '../context/ToastContext';
import { downloadBlob, formatCurrency, formatDate } from '../utils/format';

const SNAPSHOT_PREPARED_VALUE = '__snapshot_prepared__';
const SNAPSHOT_APPROVED_VALUE = '__snapshot_approved__';
const FUND_CATEGORY_OPTIONS = [
  { value: 'Tithes & Offering', label: 'Tithes & Offering' },
  { value: 'Merchandise Income', label: 'Merchandise Income' },
  { value: 'Love Gift / Donation', label: 'Love Gift / Donation' },
  { value: 'Other Income', label: 'Other Income' },
];

function parseReceiptTokens(raw: string): string[] {
  return raw
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

function mergeReceipts(existing: string[], incoming: string[]): string[] {
  const next = [...existing];
  for (const token of incoming) {
    if (token && !next.includes(token)) {
      next.push(token);
    }
  }
  return next;
}

function toDateInputValue(iso?: string | null): string {
  if (!iso) {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '';
  const y = parsed.getFullYear();
  const m = String(parsed.getMonth() + 1).padStart(2, '0');
  const d = String(parsed.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const ExpensesPage: React.FC = () => {
  const toast = useToast();
  const [voucherToDelete, setVoucherToDelete] = useState<ExpenseVoucher | null>(null);
  const [deletingVoucher, setDeletingVoucher] = useState(false);

  // Data state
  const [cashFlow, setCashFlow] = useState<CashFlowSummary | null>(null);
  const [categories, setCategories] = useState<BudgetCategory[]>([]);
  const [vouchers, setVouchers] = useState<ExpenseVoucher[]>([]);
  const [funds, setFunds] = useState<FundEntry[]>([]);
  const [workingCommittee, setWorkingCommittee] = useState<WorkingCommitteeMember[]>([]);

  // Active tab
  const [activeTab, setActiveTab] = useState<'vouchers' | 'budgets' | 'funds' | 'cashflow'>('vouchers');

  // Filters
  const [categoryFilter, setCategoryFilter] = useState('');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  // Loading states
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [loadingVouchers, setLoadingVouchers] = useState(false);
  const [downloadingSummaryPdf, setDownloadingSummaryPdf] = useState(false);
  const [downloadingVoucherId, setDownloadingVoucherId] = useState<number | null>(null);

  // Create / Edit Voucher Modal
  const [voucherModalOpen, setVoucherModalOpen] = useState(false);
  const [editingVoucher, setEditingVoucher] = useState<ExpenseVoucher | null>(null);
  const [voucherDateInput, setVoucherDateInput] = useState('');
  const [expenseType, setExpenseType] = useState('');
  const [preparedByValue, setPreparedByValue] = useState('');
  const [approvedByValue, setApprovedByValue] = useState('');
  const [receivedBy, setReceivedBy] = useState('');
  const [receiptNumbers, setReceiptNumbers] = useState<string[]>([]);
  const [receiptDraft, setReceiptDraft] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [sukliInput, setSukliInput] = useState('0');
  const [remarksInput, setRemarksInput] = useState('');
  const [voucherFormError, setVoucherFormError] = useState<string | null>(null);
  const [savingVoucher, setSavingVoucher] = useState(false);

  // Quick View & Sukli Modal (clicking Voucher #)
  const [quickViewVoucher, setQuickViewVoucher] = useState<ExpenseVoucher | null>(null);
  const [quickSukliInput, setQuickSukliInput] = useState('0');
  const [quickSukliError, setQuickSukliError] = useState<string | null>(null);
  const [savingQuickSukli, setSavingQuickSukli] = useState(false);

  // Edit Budget Category Modal
  const [editingCategory, setEditingCategory] = useState<BudgetCategory | null>(null);
  const [categoryBudgetInput, setCategoryBudgetInput] = useState('');
  const [categoryFormError, setCategoryFormError] = useState<string | null>(null);
  const [savingCategory, setSavingCategory] = useState(false);

  // Create / Edit Additional Fund Modal
  const [fundModalOpen, setFundModalOpen] = useState(false);
  const [editingFund, setEditingFund] = useState<FundEntry | null>(null);
  const [fundDateInput, setFundDateInput] = useState('');
  const [fundCategory, setFundCategory] = useState('Tithes & Offering');
  const [fundAmountInput, setFundAmountInput] = useState('');
  const [fundRecordedBy, setFundRecordedBy] = useState('');
  const [fundRefNumber, setFundRefNumber] = useState('');
  const [fundNotes, setFundNotes] = useState('');
  const [fundFormError, setFundFormError] = useState<string | null>(null);
  const [savingFund, setSavingFund] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search), 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  const openOrDownloadPdf = useCallback(
    (blob: Blob, filename: string) => {
      const url = URL.createObjectURL(blob);
      const win = window.open(url, '_blank');
      if (win) {
        try {
          win.opener = null;
        } catch {
          /* ignore */
        }
        toast.success('PDF opened in new tab', filename);
      } else {
        downloadBlob(blob, filename);
        toast.success('PDF downloaded', filename);
      }
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    },
    [toast]
  );

  const loadSummaryAndCommittee = useCallback(async () => {
    const [cf, wc, fundRows] = await Promise.all([
      api.expenses.cashFlow(),
      api.expenses.workingCommittee(),
      api.expenses.funds(),
    ]);
    setCashFlow(cf);
    setCategories(cf.categories || []);
    setWorkingCommittee(wc);
    setFunds(fundRows);
  }, []);

  const fetchVouchers = useCallback(async () => {
    setLoadingVouchers(true);
    try {
      const rows = await api.expenses.vouchers({
        expense_type: categoryFilter || undefined,
        search: debouncedSearch.trim() || undefined,
      });
      setVouchers(rows);
    } catch (err) {
      toast.error(
        'Failed to load expense vouchers',
        err instanceof ApiError ? err.message : 'Please try again.'
      );
    } finally {
      setLoadingVouchers(false);
    }
  }, [categoryFilter, debouncedSearch, toast]);

  const refreshAll = useCallback(async () => {
    setLoadingInitial(true);
    try {
      await Promise.all([
        loadSummaryAndCommittee(),
        api.expenses
          .vouchers({
            expense_type: categoryFilter || undefined,
            search: debouncedSearch.trim() || undefined,
          })
          .then(setVouchers),
      ]);
    } catch (err) {
      toast.error(
        'Failed to load expenses & cash flow',
        err instanceof ApiError ? err.message : 'Please try again.'
      );
    } finally {
      setLoadingInitial(false);
    }
  }, [categoryFilter, debouncedSearch, loadSummaryAndCommittee, toast]);

  useEffect(() => {
    refreshAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!loadingInitial) {
      fetchVouchers();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [categoryFilter, debouncedSearch]);

  const handleDeleteVoucher = async () => {
    if (!voucherToDelete) return;
    setDeletingVoucher(true);
    try {
      await api.expenses.deleteVoucher(voucherToDelete.id);
      toast.success('Expense voucher deleted', voucherToDelete.voucher_number);
      setVoucherToDelete(null);
      await refreshAll();
    } catch (err) {
      toast.error(
        'Failed to delete voucher',
        err instanceof ApiError ? err.message : 'Please try again.'
      );
    } finally {
      setDeletingVoucher(false);
    }
  };

  // PDF handlers
  const handleDownloadSummaryPdf = async () => {
    setDownloadingSummaryPdf(true);
    try {
      const blob = await api.expenses.downloadSummaryPdf();
      openOrDownloadPdf(blob, 'sidlak_2026_cash_flow_summary.pdf');
    } catch (err) {
      toast.error(
        'Failed to generate Cash Flow Summary PDF',
        err instanceof ApiError ? err.message : 'Please try again.'
      );
    } finally {
      setDownloadingSummaryPdf(false);
    }
  };

  const handleDownloadVoucherPdf = async (v: ExpenseVoucher) => {
    setDownloadingVoucherId(v.id);
    try {
      const blob = await api.expenses.downloadVoucherPdf(v.id);
      openOrDownloadPdf(blob, `voucher_${v.voucher_number}.pdf`);
    } catch (err) {
      toast.error(
        'Failed to generate Voucher PDF',
        err instanceof ApiError ? err.message : 'Please try again.'
      );
    } finally {
      setDownloadingVoucherId(null);
    }
  };

  // Create / Edit Voucher Modal helpers
  const openCreateVoucherModal = () => {
    setEditingVoucher(null);
    setVoucherDateInput(toDateInputValue());
    setExpenseType(categories[0]?.name || 'HONORARIUM');
    setPreparedByValue('');
    setApprovedByValue('');
    setReceivedBy('');
    setReceiptNumbers([]);
    setReceiptDraft('');
    setAmountInput('');
    setSukliInput('0');
    setRemarksInput('');
    setVoucherFormError(null);
    setVoucherModalOpen(true);
  };

  const openEditVoucherModal = (v: ExpenseVoucher) => {
    setEditingVoucher(v);
    setVoucherDateInput(toDateInputValue(v.voucher_date));
    setExpenseType(v.expense_type);
    setPreparedByValue(
      v.prepared_by_delegate_id !== null
        ? String(v.prepared_by_delegate_id)
        : v.prepared_by
          ? SNAPSHOT_PREPARED_VALUE
          : ''
    );
    setApprovedByValue(
      v.approved_by_delegate_id !== null
        ? String(v.approved_by_delegate_id)
        : v.approved_by
          ? SNAPSHOT_APPROVED_VALUE
          : ''
    );
    setReceivedBy(v.received_by);
    setReceiptNumbers(Array.isArray(v.receipt_numbers) ? [...v.receipt_numbers] : []);
    setReceiptDraft('');
    setAmountInput(String(v.amount));
    setSukliInput(String(v.change_returned ?? 0));
    setRemarksInput(v.remarks || '');
    setVoucherFormError(null);
    setVoucherModalOpen(true);
  };

  const commitDraftReceipts = () => {
    const tokens = parseReceiptTokens(receiptDraft);
    if (tokens.length > 0) {
      setReceiptNumbers((prev) => mergeReceipts(prev, tokens));
    }
    setReceiptDraft('');
  };

  const handleReceiptDraftKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commitDraftReceipts();
    }
  };

  const removeReceiptChip = (token: string) => {
    setReceiptNumbers((prev) => prev.filter((item) => item !== token));
  };

  // Working committee dropdown options (with fallback existing snapshot when editing)
  const workingCommitteeBaseOptions = useMemo(
    () =>
      workingCommittee.map((m) => ({
        value: String(m.id),
        label: m.full_name,
        sublabel: [m.nickname ? `"${m.nickname}"` : null, m.church_name, m.zone_name]
          .filter(Boolean)
          .join(' · '),
      })),
    [workingCommittee]
  );

  const preparedByOptions = useMemo(() => {
    if (!editingVoucher) return workingCommitteeBaseOptions;
    if (
      editingVoucher.prepared_by_delegate_id !== null &&
      !workingCommittee.some((m) => m.id === editingVoucher.prepared_by_delegate_id)
    ) {
      return [
        {
          value: String(editingVoucher.prepared_by_delegate_id),
          label: `${editingVoucher.prepared_by} (Recorded Signatory)`,
          sublabel: 'Preserved from existing voucher',
        },
        ...workingCommitteeBaseOptions,
      ];
    }
    if (editingVoucher.prepared_by_delegate_id === null && editingVoucher.prepared_by) {
      return [
        {
          value: SNAPSHOT_PREPARED_VALUE,
          label: `${editingVoucher.prepared_by} (Recorded Signatory)`,
          sublabel: 'Preserved snapshot',
        },
        ...workingCommitteeBaseOptions,
      ];
    }
    return workingCommitteeBaseOptions;
  }, [editingVoucher, workingCommittee, workingCommitteeBaseOptions]);

  const approvedByOptions = useMemo(() => {
    if (!editingVoucher) return workingCommitteeBaseOptions;
    if (
      editingVoucher.approved_by_delegate_id !== null &&
      !workingCommittee.some((m) => m.id === editingVoucher.approved_by_delegate_id)
    ) {
      return [
        {
          value: String(editingVoucher.approved_by_delegate_id),
          label: `${editingVoucher.approved_by} (Recorded Signatory)`,
          sublabel: 'Preserved from existing voucher',
        },
        ...workingCommitteeBaseOptions,
      ];
    }
    if (editingVoucher.approved_by_delegate_id === null && editingVoucher.approved_by) {
      return [
        {
          value: SNAPSHOT_APPROVED_VALUE,
          label: `${editingVoucher.approved_by} (Recorded Signatory)`,
          sublabel: 'Preserved snapshot',
        },
        ...workingCommitteeBaseOptions,
      ];
    }
    return workingCommitteeBaseOptions;
  }, [editingVoucher, workingCommittee, workingCommitteeBaseOptions]);

  const categoryOptions = useMemo(
    () =>
      categories.map((c) => ({
        value: c.name,
        label: c.name,
        sublabel: `Remaining: ${formatCurrency(c.remaining_amount)}`,
      })),
    [categories]
  );

  const parsedModalAmount = amountInput.trim() === '' ? NaN : Number(amountInput);
  const parsedModalSukli = sukliInput.trim() === '' ? 0 : Number(sukliInput);
  const modalNetPreview =
    Number.isFinite(parsedModalAmount) && Number.isFinite(parsedModalSukli)
      ? Math.round((parsedModalAmount - parsedModalSukli) * 100) / 100
      : null;

  const handleSaveVoucher = async (e: React.FormEvent) => {
    e.preventDefault();
    setVoucherFormError(null);

    if (!expenseType) {
      setVoucherFormError('Please select an expense category.');
      return;
    }
    if (!preparedByValue) {
      setVoucherFormError('Please select who prepared this voucher (Working Committee).');
      return;
    }
    if (!approvedByValue) {
      setVoucherFormError('Please select who approved this voucher (Working Committee).');
      return;
    }
    const cleanReceivedBy = receivedBy.trim();
    if (!cleanReceivedBy) {
      setVoucherFormError('Received By is required.');
      return;
    }

    const amountNum = Number(amountInput);
    if (amountInput.trim() === '' || !Number.isFinite(amountNum) || amountNum < 0) {
      setVoucherFormError('Please enter a valid Amount Released (0 or higher).');
      return;
    }
    const sukliNum = sukliInput.trim() === '' ? 0 : Number(sukliInput);
    if (!Number.isFinite(sukliNum) || sukliNum < 0) {
      setVoucherFormError('Change Returned (Sukli) must be 0 or higher.');
      return;
    }
    if (sukliNum > amountNum) {
      setVoucherFormError('Change Returned (Sukli) cannot exceed Amount Released.');
      return;
    }

    // Auto-commit any pending receipt text still inside the input box on submit
    const pendingTokens = parseReceiptTokens(receiptDraft);
    const finalReceipts = mergeReceipts(receiptNumbers, pendingTokens);

    let resolvedVoucherDate: string | undefined;
    if (voucherDateInput.trim()) {
      if (
        editingVoucher &&
        toDateInputValue(editingVoucher.voucher_date) === voucherDateInput.trim()
      ) {
        resolvedVoucherDate = editingVoucher.voucher_date;
      } else {
        resolvedVoucherDate = `${voucherDateInput.trim()}T12:00:00Z`;
      }
    }

    setSavingVoucher(true);
    try {
      if (editingVoucher) {
        const updatePayload: ExpenseVoucherUpdatePayload = {
          expense_type: expenseType,
          receipt_numbers: finalReceipts,
          received_by: cleanReceivedBy,
          remarks: remarksInput.trim() || null,
          amount: Math.round(amountNum * 100) / 100,
          change_returned: Math.round(sukliNum * 100) / 100,
          ...(resolvedVoucherDate ? { voucher_date: resolvedVoucherDate } : {}),
        };
        if (preparedByValue !== SNAPSHOT_PREPARED_VALUE) {
          updatePayload.prepared_by_delegate_id = Number(preparedByValue);
        }
        if (approvedByValue !== SNAPSHOT_APPROVED_VALUE) {
          updatePayload.approved_by_delegate_id = Number(approvedByValue);
        }
        const updated = await api.expenses.updateVoucher(editingVoucher.id, updatePayload);
        toast.success('Expense voucher updated', updated.voucher_number);
      } else {
        const createPayload: ExpenseVoucherCreatePayload = {
          expense_type: expenseType,
          receipt_numbers: finalReceipts,
          prepared_by_delegate_id: Number(preparedByValue),
          approved_by_delegate_id: Number(approvedByValue),
          received_by: cleanReceivedBy,
          remarks: remarksInput.trim() || null,
          amount: Math.round(amountNum * 100) / 100,
          change_returned: Math.round(sukliNum * 100) / 100,
          ...(resolvedVoucherDate ? { voucher_date: resolvedVoucherDate } : {}),
        };
        const created = await api.expenses.createVoucher(createPayload);
        toast.success('Expense voucher created', created.voucher_number);
      }

      setVoucherModalOpen(false);
      setReceiptDraft('');
      await Promise.all([loadSummaryAndCommittee(), fetchVouchers()]);
    } catch (err) {
      setVoucherFormError(
        err instanceof ApiError ? err.message : 'Failed to save expense voucher.'
      );
    } finally {
      setSavingVoucher(false);
    }
  };

  // Quick View & Sukli Modal handlers
  const openQuickViewModal = (v: ExpenseVoucher) => {
    setQuickViewVoucher(v);
    setQuickSukliInput(String(v.change_returned ?? 0));
    setQuickSukliError(null);
  };

  const quickSukliNum =
    quickSukliInput.trim() === '' ? 0 : Number(quickSukliInput);
  const quickNetPreview =
    quickViewVoucher && Number.isFinite(quickSukliNum)
      ? Math.round((quickViewVoucher.amount - quickSukliNum) * 100) / 100
      : null;

  const handleSaveQuickSukli = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickViewVoucher) return;
    setQuickSukliError(null);

    const parsed = quickSukliInput.trim() === '' ? 0 : Number(quickSukliInput);
    if (!Number.isFinite(parsed) || parsed < 0) {
      setQuickSukliError('Change returned (sukli) must be 0 or greater.');
      return;
    }
    if (parsed > quickViewVoucher.amount) {
      setQuickSukliError(
        `Change returned cannot exceed amount released (${formatCurrency(quickViewVoucher.amount)}).`
      );
      return;
    }

    setSavingQuickSukli(true);
    try {
      const updated = await api.expenses.updateSukli(
        quickViewVoucher.id,
        Math.round(parsed * 100) / 100
      );
      setQuickViewVoucher(updated);
      setQuickSukliInput(String(updated.change_returned));
      setVouchers((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item))
      );
      await loadSummaryAndCommittee();
      toast.success(
        'Change returned (sukli) updated',
        `${updated.voucher_number} · Net: ${formatCurrency(updated.net_amount)}`
      );
    } catch (err) {
      setQuickSukliError(
        err instanceof ApiError ? err.message : 'Failed to update change returned.'
      );
    } finally {
      setSavingQuickSukli(false);
    }
  };

  // Edit Budget Category Modal handlers
  const openCategoryEditModal = (cat: BudgetCategory) => {
    setEditingCategory(cat);
    setCategoryBudgetInput(String(cat.allocated_amount));
    setCategoryFormError(null);
  };

  const handleSaveCategoryBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCategory) return;
    setCategoryFormError(null);

    const parsed = Number(categoryBudgetInput);
    if (categoryBudgetInput.trim() === '' || !Number.isFinite(parsed) || parsed < 0) {
      setCategoryFormError('Allocated budget must be 0 or higher.');
      return;
    }

    setSavingCategory(true);
    try {
      await api.expenses.updateCategory(
        editingCategory.id,
        Math.round(parsed * 100) / 100
      );
      await loadSummaryAndCommittee();
      toast.success('Budget updated', editingCategory.name);
      setEditingCategory(null);
    } catch (err) {
      setCategoryFormError(
        err instanceof ApiError ? err.message : 'Failed to update budget category.'
      );
    } finally {
      setSavingCategory(false);
    }
  };

  // Additional Fund Modal handlers
  const openCreateFundModal = () => {
    setEditingFund(null);
    setFundDateInput(toDateInputValue(null));
    setFundCategory('Tithes & Offering');
    setFundAmountInput('');
    setFundRecordedBy('');
    setFundRefNumber('');
    setFundNotes('');
    setFundFormError(null);
    setFundModalOpen(true);
  };

  const openEditFundModal = (entry: FundEntry) => {
    setEditingFund(entry);
    setFundDateInput(toDateInputValue(entry.entry_date));
    setFundCategory(entry.category);
    setFundAmountInput(String(entry.amount));
    setFundRecordedBy(entry.recorded_by);
    setFundRefNumber(entry.reference_number || '');
    setFundNotes(entry.notes || '');
    setFundFormError(null);
    setFundModalOpen(true);
  };

  const handleSaveFund = async (e: React.FormEvent) => {
    e.preventDefault();
    setFundFormError(null);

    const parsedAmount = Number(fundAmountInput);
    if (fundAmountInput.trim() === '' || !Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setFundFormError('Amount must be greater than 0.');
      return;
    }
    const cleanRecordedBy = fundRecordedBy.trim();
    if (!cleanRecordedBy) {
      setFundFormError('Please enter who received or recorded this fund.');
      return;
    }

    let resolvedDate: string | undefined;
    if (fundDateInput.trim()) {
      if (editingFund && toDateInputValue(editingFund.entry_date) === fundDateInput.trim()) {
        resolvedDate = editingFund.entry_date;
      } else {
        resolvedDate = `${fundDateInput.trim()}T12:00:00Z`;
      }
    }

    setSavingFund(true);
    try {
      if (editingFund) {
        const payload: FundEntryUpdatePayload = {
          category: fundCategory,
          amount: Math.round(parsedAmount * 100) / 100,
          recorded_by: cleanRecordedBy,
          reference_number: fundRefNumber.trim() || null,
          notes: fundNotes.trim() || null,
          ...(resolvedDate ? { entry_date: resolvedDate } : {}),
        };
        await api.expenses.updateFund(editingFund.id, payload);
        toast.success('Fund entry updated', fundCategory);
      } else {
        const payload: FundEntryCreatePayload = {
          category: fundCategory,
          amount: Math.round(parsedAmount * 100) / 100,
          recorded_by: cleanRecordedBy,
          reference_number: fundRefNumber.trim() || null,
          notes: fundNotes.trim() || null,
          ...(resolvedDate ? { entry_date: resolvedDate } : {}),
        };
        await api.expenses.createFund(payload);
        toast.success('Additional fund recorded', fundCategory);
      }
      setFundModalOpen(false);
      await loadSummaryAndCommittee();
    } catch (err) {
      setFundFormError(err instanceof ApiError ? err.message : 'Failed to save fund entry.');
    } finally {
      setSavingFund(false);
    }
  };

  const fundsTotal = useMemo(
    () => funds.reduce((sum, item) => sum + item.amount, 0),
    [funds]
  );

  const categoryTotals = useMemo(() => {
    return categories.reduce(
      (acc, c) => {
        acc.allocated += c.allocated_amount;
        acc.spent += c.spent_amount;
        acc.remaining += c.remaining_amount;
        return acc;
      },
      { allocated: 0, spent: 0, remaining: 0 }
    );
  }, [categories]);

  const endingBalance = cashFlow?.ending_cash_balance ?? 0;
  const isNegativeBalance = endingBalance < 0;
  const hasFilters = Boolean(categoryFilter || search.trim());

  if (loadingInitial && !cashFlow) {
    return <Spinner label="Loading expenses, vouchers & cash flow..." />;
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <header className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-bold tracking-wide text-amber-950 sm:text-3xl">
            Expenses, Vouchers &amp; Cash Flow
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-stone-600">
            Budget allocations, numbered vouchers, change returned (sukli) and the live cash balance.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={refreshAll}
            disabled={loadingInitial || loadingVouchers}
            className="fi-btn-secondary"
          >
            <RefreshCw
              className={`h-4 w-4 ${loadingInitial || loadingVouchers ? 'animate-spin' : ''}`}
            />
            Refresh
          </button>
          <button
            type="button"
            onClick={handleDownloadSummaryPdf}
            disabled={downloadingSummaryPdf}
            className="fi-btn-secondary"
          >
            <Printer className="h-4 w-4" />
            {downloadingSummaryPdf ? 'Generating PDF...' : 'Summary PDF'}
          </button>
          <button type="button" onClick={openCreateVoucherModal} className="fi-btn-primary">
            <Plus className="h-4 w-4" />
            New voucher
          </button>
        </div>
      </header>

      {/* Compact Cash Flow KPI Strip */}
      {cashFlow && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="fi-card px-4 py-3.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                Total Cash In
              </span>
              <span className="text-[11px] font-medium text-stone-400">Reg + Churches + Funds</span>
            </div>
            <p className="mt-1.5 text-xl font-extrabold tracking-tight tabular-nums text-stone-900 sm:text-2xl">
              {formatCurrency(cashFlow.total_cash_in)}
            </p>
          </div>

          <div className="fi-card px-4 py-3.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                Net Expenses
              </span>
              <span className="text-[11px] font-medium text-stone-400">
                {cashFlow.vouchers_count} voucher{cashFlow.vouchers_count === 1 ? '' : 's'}
              </span>
            </div>
            <p className="mt-1.5 text-xl font-extrabold tracking-tight tabular-nums text-stone-900 sm:text-2xl">
              {formatCurrency(cashFlow.total_net_expenses)}
            </p>
          </div>

          <div
            className={`fi-card px-4 py-3.5 ${
              isNegativeBalance
                ? 'border-rose-300 bg-rose-50/60'
                : 'border-emerald-200/80 bg-emerald-50/40'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                Ending Balance
              </span>
              {isNegativeBalance ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-800">
                  <AlertTriangle className="h-3 w-3" />
                  Deficit
                </span>
              ) : (
                <Wallet className="h-4 w-4 text-emerald-700" />
              )}
            </div>
            <p
              className={`mt-1.5 text-xl font-extrabold tracking-tight tabular-nums sm:text-2xl ${
                isNegativeBalance ? 'text-rose-700' : 'text-emerald-800'
              }`}
            >
              {formatCurrency(endingBalance)}
            </p>
          </div>

          <div className="fi-card px-4 py-3.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                Budget Allocated
              </span>
              <Calculator className="h-4 w-4 text-amber-700/70" />
            </div>
            <p className="mt-1.5 text-xl font-extrabold tracking-tight tabular-nums text-[#5a3208] sm:text-2xl">
              {formatCurrency(cashFlow.total_budget_allocated)}
            </p>
          </div>
        </div>
      )}

      {/* Tab Navigation Bar */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-amber-200/80 pb-px">
        <button
          type="button"
          onClick={() => setActiveTab('vouchers')}
          className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold transition ${
            activeTab === 'vouchers'
              ? 'border-[#8f4e0c] text-[#5a3208]'
              : 'border-transparent text-stone-500 hover:text-stone-900'
          }`}
        >
          <Receipt className="h-4 w-4" />
          Expense Vouchers
          <span
            className={`rounded-full px-2 py-0.5 text-xs tabular-nums ${
              activeTab === 'vouchers'
                ? 'bg-amber-100 text-[#7a440b]'
                : 'bg-stone-100 text-stone-600'
            }`}
          >
            {vouchers.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('budgets')}
          className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold transition ${
            activeTab === 'budgets'
              ? 'border-[#8f4e0c] text-[#5a3208]'
              : 'border-transparent text-stone-500 hover:text-stone-900'
          }`}
        >
          <Coins className="h-4 w-4" />
          Budget Categories
          <span
            className={`rounded-full px-2 py-0.5 text-xs tabular-nums ${
              activeTab === 'budgets'
                ? 'bg-amber-100 text-[#7a440b]'
                : 'bg-stone-100 text-stone-600'
            }`}
          >
            {categories.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('funds')}
          className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold transition ${
            activeTab === 'funds'
              ? 'border-[#8f4e0c] text-[#5a3208]'
              : 'border-transparent text-stone-500 hover:text-stone-900'
          }`}
        >
          <Banknote className="h-4 w-4" />
          Additional Funds
          <span
            className={`rounded-full px-2 py-0.5 text-xs tabular-nums ${
              activeTab === 'funds'
                ? 'bg-amber-100 text-[#7a440b]'
                : 'bg-stone-100 text-stone-600'
            }`}
          >
            {funds.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('cashflow')}
          className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold transition ${
            activeTab === 'cashflow'
              ? 'border-[#8f4e0c] text-[#5a3208]'
              : 'border-transparent text-stone-500 hover:text-stone-900'
          }`}
        >
          <Wallet className="h-4 w-4" />
          Cash Flow Breakdown
        </button>
      </div>

      {/* Tab 1: Expense Vouchers */}
      {activeTab === 'vouchers' && (
      <div className="fi-card overflow-hidden">
        {/* Voucher Filters & Quick Hint */}
        <div className="border-b border-stone-100 bg-[#fffdf7]/80 px-5 py-3.5 dark:bg-[#1d1a16]/90">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
            <div className="relative sm:col-span-6">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-stone-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search voucher #, received by, receipt #, signatory, remarks..."
                className="fi-input pl-9"
              />
            </div>

            <div className="sm:col-span-4">
              <CustomSelect
                value={categoryFilter}
                onChange={setCategoryFilter}
                options={[
                  { value: '', label: 'All Categories' },
                  ...categories.map((c) => ({ value: c.name, label: c.name })),
                ]}
                ariaLabel="Filter vouchers by expense category"
              />
            </div>

            <div className="flex items-center sm:col-span-2">
              {hasFilters ? (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setDebouncedSearch('');
                    setCategoryFilter('');
                  }}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-amber-200 bg-white px-3 py-2 text-xs font-semibold text-amber-800 transition hover:bg-amber-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset
                </button>
              ) : (
                <span className="text-xs text-stone-400">
                  Click <strong className="text-amber-800">Voucher #</strong> for sukli
                </span>
              )}
            </div>
          </div>
        </div>

        {loadingVouchers ? (
          <Spinner label="Loading vouchers..." className="py-12" />
        ) : vouchers.length === 0 ? (
          <EmptyState
            icon={<Receipt className="h-6 w-6" />}
            title={hasFilters ? 'No matching expense vouchers' : 'No expense vouchers yet'}
            description={
              hasFilters
                ? 'Try clearing or adjusting your category filter and search term.'
                : 'Record your first disbursement voucher with automatic V-2026-XXXX numbering.'
            }
            action={
              hasFilters ? (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setDebouncedSearch('');
                    setCategoryFilter('');
                  }}
                  className="fi-btn-secondary"
                >
                  Clear Filters
                </button>
              ) : (
                <button
                  type="button"
                  onClick={openCreateVoucherModal}
                  className="fi-btn-primary"
                >
                  <Plus className="h-4 w-4" />
                  New Expense Voucher
                </button>
              )
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-stone-200/80 text-left text-sm">
              <thead className="bg-stone-50/80 text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                <tr>
                  <th className="px-4 py-3">Voucher #</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Received By &amp; Remarks</th>
                  <th className="px-4 py-3">Receipt #(s)</th>
                  <th className="px-4 py-3">Prepared / Approved</th>
                  <th className="px-4 py-3 text-right">Released</th>
                  <th className="px-4 py-3 text-right">Sukli</th>
                  <th className="px-4 py-3 text-right">Net Expense</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 bg-white">
                {vouchers.map((v) => (
                  <tr key={v.id} className="transition hover:bg-amber-50/35">
                    <td className="whitespace-nowrap px-4 py-3">
                      <button
                        type="button"
                        onClick={() => openQuickViewModal(v)}
                        className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-1 font-mono text-xs font-bold text-[#7a440b] ring-1 ring-inset ring-amber-300/80 transition hover:bg-amber-100 hover:text-[#5a3208]"
                        title="Open Voucher Quick View & Update Sukli"
                      >
                        {v.voucher_number}
                      </button>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-stone-600">
                      {formatDate(v.voucher_date)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <span className="inline-flex items-center rounded-full bg-stone-100 px-2.5 py-0.5 text-[11px] font-semibold text-stone-800">
                        {v.expense_type}
                      </span>
                    </td>
                    <td className="max-w-[230px] px-4 py-3">
                      <div className="truncate font-semibold text-stone-900" title={v.received_by}>
                        {v.received_by}
                      </div>
                      {v.remarks && (
                        <div className="mt-0.5 truncate text-xs text-stone-500" title={v.remarks}>
                          {v.remarks}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {v.receipt_numbers && v.receipt_numbers.length > 0 ? (
                        <div className="flex max-w-[190px] flex-wrap gap-1">
                          {v.receipt_numbers.map((rn, idx) => (
                            <span
                              key={`${rn}-${idx}`}
                              className="inline-flex items-center whitespace-nowrap rounded bg-amber-50/90 px-1.5 py-0.5 font-mono text-[11px] font-medium text-amber-900 ring-1 ring-inset ring-amber-200"
                            >
                              {rn}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-xs text-stone-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-stone-600">
                      <div className="truncate max-w-[180px]" title={`Prepared by: ${v.prepared_by}`}>
                        <span className="text-stone-400">Prep:</span>{' '}
                        <span className="font-medium text-stone-800">{v.prepared_by}</span>
                      </div>
                      <div className="mt-0.5 truncate max-w-[180px]" title={`Approved by: ${v.approved_by}`}>
                        <span className="text-stone-400">Appr:</span>{' '}
                        <span className="font-medium text-stone-800">{v.approved_by}</span>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-medium tabular-nums text-stone-800">
                      {formatCurrency(v.amount)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                      {v.change_returned > 0 ? (
                        <button
                          type="button"
                          onClick={() => openQuickViewModal(v)}
                          className="font-semibold text-emerald-700 hover:underline"
                          title="Click to update sukli"
                        >
                          {formatCurrency(v.change_returned)}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openQuickViewModal(v)}
                          className="text-xs text-stone-400 hover:text-amber-700 hover:underline"
                          title="Click to record sukli"
                        >
                          ₱0.00
                        </button>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-bold tabular-nums text-[#5a3208]">
                      {formatCurrency(v.net_amount)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleDownloadVoucherPdf(v)}
                          disabled={downloadingVoucherId === v.id}
                          className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-white px-2 py-1 text-xs font-semibold text-[#7a440b] transition hover:border-amber-300 hover:bg-amber-50 disabled:opacity-50"
                          title="Print / Download A5 Landscape Voucher PDF"
                        >
                          <Printer className="h-3.5 w-3.5" />
                          {downloadingVoucherId === v.id ? '...' : 'PDF'}
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditVoucherModal(v)}
                          className="rounded-lg p-1.5 text-stone-400 transition hover:bg-stone-100 hover:text-stone-700"
                          title="Edit voucher"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setVoucherToDelete(v)}
                          className="rounded-lg p-1.5 text-stone-400 transition hover:bg-rose-50 hover:text-rose-600"
                          title="Delete voucher"
                          aria-label={`Delete voucher ${v.voucher_number}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      )}

      {/* Tab 2: 9 Budget Categories */}
      {activeTab === 'budgets' && (
      <div className="fi-card overflow-hidden">
        <div className="flex flex-col justify-between gap-2 border-b border-amber-100 px-6 py-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-base font-bold text-stone-900">
              Convention Budget Categories ({categories.length})
            </h2>
            <p className="text-xs text-stone-500">
              All authenticated officers may adjust category budget allocations anytime. Over-budget categories are flagged without blocking disbursements.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-900 ring-1 ring-inset ring-amber-200">
            <Coins className="h-3.5 w-3.5 text-amber-700" />
            Total Allocated: {formatCurrency(categoryTotals.allocated)}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-stone-200/80 text-left text-sm">
            <thead className="bg-stone-50/80 text-[11px] font-semibold uppercase tracking-wider text-stone-500">
              <tr>
                <th className="px-6 py-3">Category</th>
                <th className="px-4 py-3 text-right">Allocated Budget</th>
                <th className="px-4 py-3 text-right">Net Spent</th>
                <th className="px-4 py-3 text-right">Remaining</th>
                <th className="w-56 px-4 py-3">Utilization</th>
                <th className="px-6 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 bg-white">
              {categories.map((cat) => {
                const isOver = cat.remaining_amount < 0;
                const pct =
                  cat.allocated_amount > 0
                    ? Math.round((cat.spent_amount / cat.allocated_amount) * 100)
                    : cat.spent_amount > 0
                      ? 100
                      : 0;
                const barWidth = Math.min(100, Math.max(0, pct));

                return (
                  <tr key={cat.id} className="transition hover:bg-amber-50/30">
                    <td className="whitespace-nowrap px-6 py-3.5 font-bold text-stone-900">
                      {cat.name}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-right font-medium tabular-nums text-stone-800">
                      {formatCurrency(cat.allocated_amount)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-right font-medium tabular-nums text-stone-700">
                      {formatCurrency(cat.spent_amount)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-right tabular-nums">
                      <span
                        className={`font-bold ${
                          isOver ? 'text-rose-700' : 'text-emerald-700'
                        }`}
                      >
                        {formatCurrency(cat.remaining_amount)}
                      </span>
                      {isOver && (
                        <span className="ml-2 inline-flex items-center rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-800">
                          Over
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-2.5">
                        <div className="h-2 flex-1 overflow-hidden rounded-full bg-stone-100">
                          <div
                            className={`h-full rounded-full transition-all duration-500 ${
                              isOver ? 'bg-rose-500' : 'bg-amber-600'
                            }`}
                            style={{ width: `${barWidth}%` }}
                          />
                        </div>
                        <span
                          className={`w-11 text-right text-xs font-semibold tabular-nums ${
                            isOver ? 'text-rose-700' : 'text-stone-500'
                          }`}
                        >
                          {pct}%
                        </span>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-6 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => openCategoryEditModal(cat)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-stone-700 transition hover:border-amber-300 hover:bg-amber-50 hover:text-amber-900"
                      >
                        <Pencil className="h-3.5 w-3.5 text-amber-700" />
                        Edit Budget
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot className="border-t border-stone-200 bg-stone-50/80 font-bold text-stone-900">
              <tr>
                <td className="px-6 py-3">Total Across All Categories</td>
                <td className="px-4 py-3 text-right tabular-nums">
                  {formatCurrency(categoryTotals.allocated)}
                </td>
                <td className="px-4 py-3 text-right tabular-nums">
                  {formatCurrency(categoryTotals.spent)}
                </td>
                <td
                  className={`px-4 py-3 text-right tabular-nums ${
                    categoryTotals.remaining < 0 ? 'text-rose-700' : 'text-[#5a3208]'
                  }`}
                >
                  {formatCurrency(categoryTotals.remaining)}
                </td>
                <td colSpan={2} className="px-6 py-3 text-right text-xs font-medium text-stone-500">
                  Net expenses reflect Amount Released − Sukli
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
      )}

      {/* Tab 3: Additional Funds */}
      {activeTab === 'funds' && (
        <div className="fi-card overflow-hidden">
          <div className="flex flex-col justify-between gap-3 border-b border-stone-100 px-6 py-4 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-base font-bold text-stone-900">
                Additional Funds &amp; Income
              </h2>
              <p className="text-xs text-stone-500">
                Record Tithes &amp; Offering, Merchandise Income, Love Gifts, or other district income. Automatically included in Total Cash In.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800 ring-1 ring-inset ring-emerald-200">
                <Banknote className="h-3.5 w-3.5 text-emerald-700" />
                Total Added: {formatCurrency(fundsTotal)}
              </span>
              <button
                type="button"
                onClick={openCreateFundModal}
                className="fi-btn-primary"
              >
                <Plus className="h-4 w-4" />
                Record Fund
              </button>
            </div>
          </div>

          {funds.length === 0 ? (
            <EmptyState
              icon={<Banknote className="h-6 w-6" />}
              title="No additional funds recorded yet"
              description="Record tithes & offering, merchandise sales, love gifts, or other income to include them in Cash In."
              action={
                <button
                  type="button"
                  onClick={openCreateFundModal}
                  className="fi-btn-primary"
                >
                  <Plus className="h-4 w-4" />
                  Record Fund
                </button>
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-stone-200/80 text-left text-sm">
                <thead className="bg-stone-50/80 text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                  <tr>
                    <th className="px-6 py-3">Date</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3">Reference #</th>
                    <th className="px-4 py-3">Recorded By</th>
                    <th className="px-4 py-3">Notes</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-6 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 bg-white">
                  {funds.map((f) => (
                    <tr key={f.id} className="transition hover:bg-amber-50/30">
                      <td className="whitespace-nowrap px-6 py-3.5 text-xs text-stone-500">
                        {formatDate(f.entry_date)}
                      </td>
                      <td className="px-4 py-3.5">
                        <span className="inline-flex rounded-full bg-amber-100/80 px-2.5 py-0.5 text-xs font-semibold text-[#7a440b]">
                          {f.category}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-stone-600">
                        {f.reference_number ? (
                          <span className="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-stone-700">
                            {f.reference_number}
                          </span>
                        ) : (
                          <span className="italic text-stone-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 font-medium text-stone-800">
                        {f.recorded_by}
                      </td>
                      <td className="max-w-xs truncate px-4 py-3.5 text-xs text-stone-500" title={f.notes || ''}>
                        {f.notes || '—'}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-right font-bold tabular-nums text-emerald-700">
                        {formatCurrency(f.amount)}
                      </td>
                      <td className="whitespace-nowrap px-6 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => openEditFundModal(f)}
                          className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-stone-700 transition hover:border-amber-300 hover:bg-amber-50 hover:text-amber-900"
                        >
                          <Pencil className="h-3.5 w-3.5 text-amber-700" />
                          Edit
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Tab 4: Cash Flow Breakdown */}
      {activeTab === 'cashflow' && cashFlow && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {/* Cash In Card */}
          <div className="fi-card p-6">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div>
                <h2 className="text-base font-bold text-stone-900">Cash In (Sources)</h2>
                <p className="text-xs text-stone-500">Registrations, Churches &amp; Additional Funds</p>
              </div>
              <span className="text-lg font-extrabold tabular-nums text-stone-900">
                {formatCurrency(cashFlow.total_cash_in)}
              </span>
            </div>
            <div className="mt-4 space-y-3 text-sm tabular-nums">
              <div className="flex items-center justify-between gap-2">
                <span className="text-stone-600">Confirmed Reg (On-Site + Approved)</span>
                <span className="whitespace-nowrap shrink-0 font-semibold text-stone-900">
                  {formatCurrency(cashFlow.confirmed_registrations_total)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-stone-600">Pending Pre-Reg (not counted)</span>
                <span className="whitespace-nowrap shrink-0 font-semibold text-amber-800">
                  {formatCurrency(cashFlow.prereg_pending_amount_total)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-stone-600">Church Contributions Paid</span>
                <span className="whitespace-nowrap shrink-0 font-semibold text-stone-900">
                  {formatCurrency(cashFlow.church_contributions_total)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-stone-600">Additional Funds (Tithes, Merch, Other)</span>
                <span className="whitespace-nowrap shrink-0 font-semibold text-emerald-700">
                  {formatCurrency(cashFlow.other_funds_total ?? 0)}
                </span>
              </div>
            </div>
          </div>

          {/* Cash Out Card */}
          <div className="fi-card p-6">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div>
                <h2 className="text-base font-bold text-stone-900">Cash Out (Expenses)</h2>
                <p className="text-xs text-stone-500">
                  Across {cashFlow.vouchers_count} voucher{cashFlow.vouchers_count === 1 ? '' : 's'}
                </p>
              </div>
              <span className="text-lg font-extrabold tabular-nums text-stone-900">
                {formatCurrency(cashFlow.total_net_expenses)}
              </span>
            </div>
            <div className="mt-4 space-y-3 text-sm tabular-nums">
              <div className="flex items-center justify-between gap-2">
                <span className="text-stone-600">Gross Cash Released</span>
                <span className="whitespace-nowrap shrink-0 font-semibold text-stone-900">
                  {formatCurrency(cashFlow.total_gross_released)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-stone-600">Less: Sukli Returned</span>
                <span className="whitespace-nowrap shrink-0 font-semibold text-emerald-700">
                  −{formatCurrency(cashFlow.total_change_returned)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 border-t border-stone-100 pt-2.5 font-bold">
                <span className="text-stone-800">Net Expenses</span>
                <span className="whitespace-nowrap shrink-0 text-[#5a3208]">
                  {formatCurrency(cashFlow.total_net_expenses)}
                </span>
              </div>
            </div>
          </div>

          {/* Ending Balance & Budget Pool Card */}
          <div
            className={`fi-card p-6 ${
              isNegativeBalance
                ? 'border-rose-300 bg-rose-50/40'
                : 'border-emerald-200/80 bg-emerald-50/30'
            }`}
          >
            <div className="flex items-center justify-between border-b border-stone-200/70 pb-3">
              <div>
                <h2 className="text-base font-bold text-stone-900">Net Cash Position</h2>
                <p className="text-xs text-stone-500">Cash In − Net Expenses</p>
              </div>
              {isNegativeBalance ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-bold text-rose-800">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Deficit
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Positive
                </span>
              )}
            </div>
            <div className="mt-4 space-y-3 text-sm tabular-nums">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-stone-700">Ending Balance</span>
                <span
                  className={`whitespace-nowrap shrink-0 text-lg font-extrabold ${
                    isNegativeBalance ? 'text-rose-700' : 'text-emerald-800'
                  }`}
                >
                  {formatCurrency(endingBalance)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 border-t border-stone-200/70 pt-2.5">
                <span className="text-stone-600">Remaining Budget Pool</span>
                <span
                  className={`whitespace-nowrap shrink-0 font-semibold ${
                    cashFlow.total_budget_allocated - cashFlow.total_net_expenses < 0
                      ? 'text-rose-700'
                      : 'text-stone-900'
                  }`}
                >
                  {formatCurrency(
                    cashFlow.total_budget_allocated - cashFlow.total_net_expenses
                  )}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Expense Voucher Modal */}
      <Modal
        open={voucherModalOpen}
        onClose={() => !savingVoucher && setVoucherModalOpen(false)}
        title={
          editingVoucher
            ? `Edit Voucher ${editingVoucher.voucher_number}`
            : 'New Expense Voucher'
        }
        description={
          editingVoucher
            ? 'Update voucher disbursement details, signatories, receipts, or sukli.'
            : 'Auto-assigns the next sequential V-2026-XXXX voucher number.'
        }
        size="xl"
        footer={
          <>
            <button
              type="button"
              onClick={() => setVoucherModalOpen(false)}
              disabled={savingVoucher}
              className="fi-btn-secondary"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="expense-voucher-form"
              disabled={savingVoucher}
              className="fi-btn-primary"
            >
              {savingVoucher
                ? 'Saving...'
                : editingVoucher
                  ? 'Save Changes'
                  : 'Create Voucher'}
            </button>
          </>
        }
      >
        <form id="expense-voucher-form" onSubmit={handleSaveVoucher} className="space-y-4">
          {voucherFormError && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{voucherFormError}</span>
            </div>
          )}

          {workingCommittee.length === 0 && (
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50/90 px-3.5 py-3 text-xs text-amber-950">
              <UserCheck className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <div>
                <p className="font-semibold">
                  No Working Committee delegates registered yet.
                </p>
                <p className="mt-0.5 text-amber-900/80">
                  Prepared By and Approved By must be selected from registered Working Committee delegates.{' '}
                  <Link
                    to="/delegates/create"
                    className="font-bold underline hover:text-amber-700"
                  >
                    Register a Working Committee delegate →
                  </Link>
                </p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="fi-label">
                Expense Category <span className="text-rose-500">*</span>
              </label>
              <CustomSelect
                value={expenseType}
                onChange={setExpenseType}
                options={categoryOptions}
                placeholder="Select category"
                ariaLabel="Expense Category"
              />
            </div>

            <div>
              <label className="fi-label">Voucher Date</label>
              <input
                type="date"
                value={voucherDateInput}
                onChange={(e) => setVoucherDateInput(e.target.value)}
                className="fi-input"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="fi-label">
                Prepared By (Working Committee) <span className="text-rose-500">*</span>
              </label>
              <CustomSelect
                value={preparedByValue}
                onChange={setPreparedByValue}
                options={preparedByOptions}
                searchable
                placeholder="Select Working Committee member..."
                ariaLabel="Prepared By Working Committee"
              />
            </div>

            <div>
              <label className="fi-label">
                Approved By (Working Committee) <span className="text-rose-500">*</span>
              </label>
              <CustomSelect
                value={approvedByValue}
                onChange={setApprovedByValue}
                options={approvedByOptions}
                searchable
                placeholder="Select Working Committee member..."
                ariaLabel="Approved By Working Committee"
              />
            </div>
          </div>

          <div>
            <label className="fi-label">
              Received By (Payee / Representative) <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              placeholder="e.g. Catering Team / Ptr. Juan Cruz"
              value={receivedBy}
              onChange={(e) => setReceivedBy(e.target.value)}
              className="fi-input"
            />
          </div>

          {/* Multi-receipt builder */}
          <div>
            <label className="fi-label">Receipt / Official Receipt #(s)</label>
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Type OR / Receipt # (separate multiple with commas, press Enter or Add)"
                value={receiptDraft}
                onChange={(e) => setReceiptDraft(e.target.value)}
                onKeyDown={handleReceiptDraftKeyDown}
                className="fi-input flex-1"
              />
              <button
                type="button"
                onClick={commitDraftReceipts}
                disabled={!receiptDraft.trim()}
                className="fi-btn-secondary shrink-0"
              >
                <Plus className="h-4 w-4" />
                Add Receipt
              </button>
            </div>
            {receiptNumbers.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {receiptNumbers.map((rn) => (
                  <span
                    key={rn}
                    className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 font-mono text-xs font-semibold text-amber-950"
                  >
                    {rn}
                    <button
                      type="button"
                      onClick={() => removeReceiptChip(rn)}
                      className="rounded-full p-0.5 text-amber-700 hover:bg-amber-200/70 hover:text-amber-950"
                      aria-label={`Remove receipt ${rn}`}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
            <p className="mt-1 text-[11px] text-stone-400">
              You can add multiple receipt numbers. Any text left in the box is automatically included on save.
            </p>
          </div>

          {/* Amount Released, Sukli & Live Net Expense Preview */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="fi-label">
                Amount Released (PHP) <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-2 text-sm font-semibold text-stone-400">
                  ₱
                </span>
                <input
                  type="number"
                  required
                  min={0}
                  step="0.01"
                  placeholder="0.00"
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  className="fi-input pl-7 tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="fi-label">Change Returned / Sukli (PHP)</label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-2 text-sm font-semibold text-stone-400">
                  ₱
                </span>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  placeholder="0.00"
                  value={sukliInput}
                  onChange={(e) => setSukliInput(e.target.value)}
                  className="fi-input pl-7 tabular-nums"
                />
              </div>
            </div>
          </div>

          <div
            className={`flex items-center justify-between rounded-xl border px-4 py-3 ${
              modalNetPreview !== null && modalNetPreview < 0
                ? 'border-rose-200 bg-rose-50/70 text-rose-800'
                : 'border-amber-200 bg-amber-50/70 text-[#5a3208]'
            }`}
          >
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider opacity-80">
                Net Expense Preview (Released − Sukli)
              </p>
              {modalNetPreview !== null && modalNetPreview < 0 && (
                <p className="text-[11px] font-medium text-rose-700">
                  Change returned cannot exceed amount released.
                </p>
              )}
            </div>
            <p className="text-lg font-extrabold tabular-nums">
              {modalNetPreview !== null ? formatCurrency(modalNetPreview) : '—'}
            </p>
          </div>

          <div>
            <label className="fi-label">Remarks / Breakdown</label>
            <textarea
              rows={3}
              placeholder="Optional breakdown of items, purpose, or notes..."
              value={remarksInput}
              onChange={(e) => setRemarksInput(e.target.value)}
              className="fi-input"
            />
          </div>
        </form>
      </Modal>

      {/* Clickable Voucher # Quick View & Sukli Update Modal */}
      <Modal
        open={Boolean(quickViewVoucher)}
        onClose={() => !savingQuickSukli && setQuickViewVoucher(null)}
        title={
          quickViewVoucher
            ? `Voucher ${quickViewVoucher.voucher_number}`
            : 'Voucher Details'
        }
        description={
          quickViewVoucher
            ? `${quickViewVoucher.expense_type} · ${formatDate(quickViewVoucher.voucher_date)}`
            : ''
        }
        size="lg"
        footer={
          quickViewVoucher && (
            <>
              <button
                type="button"
                onClick={() => handleDownloadVoucherPdf(quickViewVoucher)}
                disabled={downloadingVoucherId === quickViewVoucher.id}
                className="fi-btn-secondary"
              >
                <Printer className="h-4 w-4 text-amber-700" />
                {downloadingVoucherId === quickViewVoucher.id
                  ? 'Generating PDF...'
                  : 'Print / Download A5 Voucher PDF'}
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = quickViewVoucher;
                  setQuickViewVoucher(null);
                  openEditVoucherModal(target);
                }}
                className="fi-btn-secondary"
              >
                <Pencil className="h-4 w-4" />
                Edit Full Voucher
              </button>
              <button
                type="button"
                onClick={() => setQuickViewVoucher(null)}
                className="fi-btn-primary"
              >
                Done
              </button>
            </>
          )
        }
      >
        {quickViewVoucher && (
          <div className="space-y-5">
            {/* Details Grid */}
            <div className="grid grid-cols-1 gap-3 rounded-xl border border-amber-200/80 bg-[#fffdf7] p-4 sm:grid-cols-2">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                  Expense Category
                </p>
                <p className="mt-0.5 text-sm font-bold text-stone-900">
                  {quickViewVoucher.expense_type}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                  Received By
                </p>
                <p className="mt-0.5 text-sm font-bold text-stone-900">
                  {quickViewVoucher.received_by}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                  Prepared By (Working Committee)
                </p>
                <p className="mt-0.5 text-sm font-medium text-stone-800">
                  {quickViewVoucher.prepared_by}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                  Approved By (Working Committee)
                </p>
                <p className="mt-0.5 text-sm font-medium text-stone-800">
                  {quickViewVoucher.approved_by}
                </p>
              </div>
              <div className="sm:col-span-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                  Receipt #(s)
                </p>
                {quickViewVoucher.receipt_numbers.length > 0 ? (
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {quickViewVoucher.receipt_numbers.map((rn, idx) => (
                      <span
                        key={`${rn}-${idx}`}
                        className="inline-flex items-center whitespace-nowrap rounded-md bg-amber-50 px-2 py-0.5 font-mono text-xs font-semibold text-amber-900 ring-1 ring-inset ring-amber-200"
                      >
                        {rn}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="mt-0.5 text-xs text-stone-400">No receipt numbers recorded</p>
                )}
              </div>
              <div className="sm:col-span-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                  Remarks / Breakdown
                </p>
                <p className="mt-0.5 whitespace-pre-wrap text-sm text-stone-700">
                  {quickViewVoucher.remarks || '—'}
                </p>
              </div>
            </div>

            {/* Financial Summary Strip */}
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-xl border border-stone-200 bg-white p-3 text-center">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                  Amount Released
                </p>
                <p className="mt-1 text-base font-bold tabular-nums text-stone-900">
                  {formatCurrency(quickViewVoucher.amount)}
                </p>
              </div>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 text-center">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
                  Sukli Returned
                </p>
                <p className="mt-1 text-base font-bold tabular-nums text-emerald-800">
                  {formatCurrency(quickViewVoucher.change_returned)}
                </p>
              </div>
              <div className="rounded-xl border border-amber-300 bg-amber-50/70 p-3 text-center">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-900">
                  Net Expense
                </p>
                <p className="mt-1 text-base font-extrabold tabular-nums text-[#5a3208]">
                  {formatCurrency(quickViewVoucher.net_amount)}
                </p>
              </div>
            </div>

            {/* Immediate Update Change Returned (Sukli) Form */}
            <form
              onSubmit={handleSaveQuickSukli}
              className="rounded-xl border border-amber-300/90 bg-gradient-to-br from-amber-50/80 via-white to-yellow-50/40 p-4"
            >
              <div className="flex items-center gap-2 text-sm font-bold text-[#5a3208]">
                <FileText className="h-4 w-4 text-amber-700" />
                Update Change Returned (Sukli)
              </div>
              <p className="mt-0.5 text-xs text-stone-500">
                Enter the cash change returned after purchase to update Net Expense and Cash Flow immediately.
              </p>

              {quickSukliError && (
                <div className="mt-3 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{quickSukliError}</span>
                </div>
              )}

              <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end">
                <div className="flex-1">
                  <label className="fi-label">Change Returned / Sukli (PHP)</label>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3 top-2 text-sm font-semibold text-stone-400">
                      ₱
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={quickViewVoucher.amount}
                      step="0.01"
                      value={quickSukliInput}
                      onChange={(e) => setQuickSukliInput(e.target.value)}
                      className="fi-input pl-7 tabular-nums"
                    />
                  </div>
                </div>

                <div className="rounded-lg border border-amber-200 bg-white px-3.5 py-2 text-right">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                    New Net Expense
                  </p>
                  <p
                    className={`text-sm font-extrabold tabular-nums ${
                      quickNetPreview !== null && quickNetPreview < 0
                        ? 'text-rose-700'
                        : 'text-[#5a3208]'
                    }`}
                  >
                    {quickNetPreview !== null ? formatCurrency(quickNetPreview) : '—'}
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={savingQuickSukli}
                  className="fi-btn-primary shrink-0"
                >
                  {savingQuickSukli ? 'Updating...' : 'Save Sukli'}
                </button>
              </div>
            </form>
          </div>
        )}
      </Modal>

      {/* Edit Budget Category Modal */}
      <Modal
        open={Boolean(editingCategory)}
        onClose={() => !savingCategory && setEditingCategory(null)}
        title={
          editingCategory ? `Edit Budget: ${editingCategory.name}` : 'Edit Budget'
        }
        description="Set the allocated budget ceiling for this expense category."
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setEditingCategory(null)}
              disabled={savingCategory}
              className="fi-btn-secondary"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="edit-category-budget-form"
              disabled={savingCategory}
              className="fi-btn-primary"
            >
              {savingCategory ? 'Saving...' : 'Save Budget'}
            </button>
          </>
        }
      >
        <form
          id="edit-category-budget-form"
          onSubmit={handleSaveCategoryBudget}
          className="space-y-4"
        >
          {categoryFormError && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{categoryFormError}</span>
            </div>
          )}

          {editingCategory && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/60 px-3.5 py-2.5 text-xs text-stone-600">
              Current Net Spent:{' '}
              <strong className="tabular-nums text-stone-900">
                {formatCurrency(editingCategory.spent_amount)}
              </strong>
            </div>
          )}

          <div>
            <label className="fi-label">
              Allocated Budget (PHP) <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute left-3 top-2 text-sm font-semibold text-stone-400">
                ₱
              </span>
              <input
                type="number"
                required
                min={0}
                step="0.01"
                value={categoryBudgetInput}
                onChange={(e) => setCategoryBudgetInput(e.target.value)}
                className="fi-input pl-7 tabular-nums"
              />
            </div>
          </div>
        </form>
      </Modal>

      {/* Record / Edit Additional Fund Modal */}
      <Modal
        open={fundModalOpen}
        onClose={() => setFundModalOpen(false)}
        title={editingFund ? 'Edit Additional Fund' : 'Record Additional Fund'}
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setFundModalOpen(false)}
              disabled={savingFund}
              className="fi-btn-secondary"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="fund-entry-form"
              disabled={savingFund}
              className="fi-btn-primary"
            >
              {savingFund ? 'Saving...' : editingFund ? 'Save Changes' : 'Record Fund'}
            </button>
          </>
        }
      >
        <form id="fund-entry-form" onSubmit={handleSaveFund} className="space-y-4">
          {fundFormError && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{fundFormError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="fi-label">
                Fund Category <span className="text-rose-500">*</span>
              </label>
              <CustomSelect
                value={fundCategory}
                onChange={setFundCategory}
                options={FUND_CATEGORY_OPTIONS}
                ariaLabel="Fund Category"
              />
            </div>

            <div>
              <label className="fi-label">Date</label>
              <input
                type="date"
                value={fundDateInput}
                onChange={(e) => setFundDateInput(e.target.value)}
                className="fi-input"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="fi-label">
                Amount (PHP) <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-2 text-sm font-semibold text-stone-400">
                  ₱
                </span>
                <input
                  type="number"
                  required
                  min={0.01}
                  step="0.01"
                  placeholder="0.00"
                  value={fundAmountInput}
                  onChange={(e) => setFundAmountInput(e.target.value)}
                  className="fi-input pl-7 tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="fi-label">Reference / OR # (Optional)</label>
              <input
                type="text"
                placeholder="e.g. OR-2026-101"
                value={fundRefNumber}
                onChange={(e) => setFundRefNumber(e.target.value)}
                className="fi-input"
              />
            </div>
          </div>

          <div>
            <label className="fi-label">
              Recorded / Received By <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              placeholder="e.g. Jane M. (Treasurer)"
              value={fundRecordedBy}
              onChange={(e) => setFundRecordedBy(e.target.value)}
              className="fi-input"
            />
          </div>

          <div>
            <label className="fi-label">Notes (Optional)</label>
            <textarea
              rows={2}
              placeholder="e.g. Day 1 morning offering, T-shirt sales batch 1..."
              value={fundNotes}
              onChange={(e) => setFundNotes(e.target.value)}
              className="fi-input"
            />
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={voucherToDelete !== null}
        onClose={() => setVoucherToDelete(null)}
        onConfirm={handleDeleteVoucher}
        title="Delete voucher"
        message={
          voucherToDelete
            ? `Delete ${voucherToDelete.voucher_number} (${formatCurrency(voucherToDelete.net_amount)}, ${voucherToDelete.received_by})? This cannot be undone.`
            : ''
        }
        confirmLabel="Delete"
        loading={deletingVoucher}
      />
    </div>
  );
};
