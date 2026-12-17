import React, { useCallback, useEffect, useState } from 'react';
import { Mic, MicOff, Plus, Store, Trash2, Wallet } from 'lucide-react';
import { useVoiceInput } from '../hooks/useVoiceInput';
import type { FinanceEntry, FinanceSummary } from '../types/app';

interface FinanceViewProps {
  onApiCall: (url: string, init?: RequestInit) => Promise<Response>;
}

export const FinanceView: React.FC<FinanceViewProps> = ({ onApiCall }) => {
  const [ledgerTab, setLedgerTab] = useState<'household' | 'business'>('household');
  const [entries, setEntries] = useState<FinanceEntry[]>([]);
  const [summary, setSummary] = useState<FinanceSummary | null>(null);
  const [loading, setLoading] = useState(true);

  const [title, setTitle] = useState('');
  const [amountMmk, setAmountMmk] = useState('');
  const [entryType, setEntryType] = useState<'expense' | 'income'>('expense');
  const [category, setCategory] = useState('Food & Market');
  const [customerName, setCustomerName] = useState('');
  const [orderStatus, setOrderStatus] = useState<'pending' | 'delivered' | 'paid'>('pending');

  const voice = useVoiceInput((text) => {
    setTitle((prev) => (prev ? `${prev} ${text}` : text));
  });

  const loadFinance = useCallback(async () => {
    setLoading(true);
    try {
      const res = await onApiCall(`/api/finance?ledgerType=${ledgerTab}&limit=40`);
      const data = await res.json();
      if (Array.isArray(data.entries)) setEntries(data.entries);
      if (data.summary) setSummary(data.summary);
    } catch (err) {
      console.error('Failed to load finance ledger:', err);
    } finally {
      setLoading(false);
    }
  }, [ledgerTab, onApiCall]);

  useEffect(() => {
    loadFinance();
  }, [loadFinance]);

  useEffect(() => {
    if (ledgerTab === 'business') {
      setEntryType('income');
      setCategory('Home Biz Order');
    } else {
      setEntryType('expense');
      setCategory('Food & Market');
    }
  }, [ledgerTab]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Math.round(Number(amountMmk) || 0);
    if (!title.trim() || amt <= 0) return;

    await onApiCall('/api/finance', {
      method: 'POST',
      body: JSON.stringify({
        ledgerType: ledgerTab,
        entryType,
        category,
        title: title.trim(),
        amountMmk: amt,
        customerName: ledgerTab === 'business' && entryType === 'income' ? customerName.trim() : null,
        orderStatus: ledgerTab === 'business' ? orderStatus : null,
      }),
    });

    setTitle('');
    setAmountMmk('');
    setCustomerName('');
    await loadFinance();
  };

  const handleUpdateOrderStatus = async (entryId: number, status: string) => {
    setEntries((prev) =>
      prev.map((e) => (e.id === entryId ? { ...e, orderStatus: status } : e)),
    );
    await onApiCall(`/api/finance/${entryId}`, {
      method: 'PATCH',
      body: JSON.stringify({ orderStatus: status }),
    });
  };

  const handleDelete = async (entryId: number) => {
    setEntries((prev) => prev.filter((e) => e.id !== entryId));
    await onApiCall(`/api/finance/${entryId}`, { method: 'DELETE' });
    await loadFinance();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            MMK Budget & Home Business Ledger
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Track family spending alongside your Eain Twinn Sipwayay (အိမ်တွင်းစီးပွားရေး) orders and profit.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-xl self-start">
          <button
            onClick={() => setLedgerTab('household')}
            className={`min-h-[40px] px-4 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
              ledgerTab === 'household'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Wallet className="w-4 h-4" />
            Household Budget
          </button>
          <button
            onClick={() => setLedgerTab('business')}
            className={`min-h-[40px] px-4 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
              ledgerTab === 'business'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Store className="w-4 h-4" />
            Home Business
          </button>
        </div>
      </div>

      {/* Summary KPI Row */}
      {summary && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {ledgerTab === 'household' ? (
            <>
              <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <p className="text-xs text-slate-500 dark:text-slate-400">Monthly Target Budget</p>
                <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                  {summary.monthlyBudgetMmk.toLocaleString()} MMK
                </p>
              </div>
              <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <p className="text-xs text-slate-500 dark:text-slate-400">Spent This Cycle</p>
                <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">
                  {summary.householdExpense.toLocaleString()} MMK
                </p>
              </div>
              <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <p className="text-xs text-slate-500 dark:text-slate-400">Remaining Safe Margin</p>
                <p
                  className={`mt-1 text-2xl font-bold font-mono tabular-nums ${
                    summary.householdRemaining >= 0
                      ? 'text-teal-700 dark:text-teal-400'
                      : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {summary.householdRemaining.toLocaleString()} MMK
                </p>
              </div>
            </>
          ) : (
            <>
              <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <p className="text-xs text-slate-500 dark:text-slate-400">Customer Order Sales</p>
                <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                  {summary.businessRevenue.toLocaleString()} MMK
                </p>
              </div>
              <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <p className="text-xs text-slate-500 dark:text-slate-400">Ingredients & Supplies</p>
                <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">
                  {summary.businessCost.toLocaleString()} MMK
                </p>
              </div>
              <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <p className="text-xs text-slate-500 dark:text-slate-400">Net Home Profit</p>
                <p
                  className={`mt-1 text-2xl font-bold font-mono tabular-nums ${
                    summary.businessProfit >= 0
                      ? 'text-teal-700 dark:text-teal-400'
                      : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {summary.businessProfit.toLocaleString()} MMK
                </p>
              </div>
            </>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Log Form */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-4 p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3 self-start"
        >
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            {ledgerTab === 'business'
              ? 'Log Order or Ingredient Cost'
              : 'Log Household Expense / Income'}
          </h2>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setEntryType('expense')}
              className={`min-h-[40px] rounded-xl text-xs font-semibold border cursor-pointer ${
                entryType === 'expense'
                  ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-transparent'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
              }`}
            >
              {ledgerTab === 'business' ? 'Ingredient / Cost' : 'Expense'}
            </button>
            <button
              type="button"
              onClick={() => setEntryType('income')}
              className={`min-h-[40px] rounded-xl text-xs font-semibold border cursor-pointer ${
                entryType === 'income'
                  ? 'bg-teal-700 text-white border-transparent'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
              }`}
            >
              {ledgerTab === 'business' ? 'Customer Order' : 'Income / Fund'}
            </button>
          </div>

          <div className="flex gap-2">
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                ledgerTab === 'business'
                  ? 'e.g. 4 boxes Homemade Shan Noodles'
                  : 'e.g. Morning market fish & greens'
              }
              className="flex-1 min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
            />
            {voice.isSupported && (
              <button
                type="button"
                onClick={voice.toggleListening}
                className={`min-h-[44px] min-w-[44px] rounded-xl border flex items-center justify-center cursor-pointer ${
                  voice.isListening
                    ? 'bg-red-600 border-red-600 text-white'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                {voice.isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
            )}
          </div>

          <input
            required
            type="number"
            min="1"
            value={amountMmk}
            onChange={(e) => setAmountMmk(e.target.value)}
            placeholder="Amount in MMK (e.g. 12500)"
            className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-mono text-slate-900 dark:text-white"
          />

          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-800 dark:text-slate-200"
          >
            {ledgerTab === 'household' ? (
              <>
                <option value="Food & Market">Food & Market</option>
                <option value="Utilities & Phone">Utilities & Phone</option>
                <option value="School & Kids">School & Kids</option>
                <option value="Health & Clinic">Health & Clinic</option>
                <option value="Transport">Transport</option>
                <option value="Monthly Household Fund">Monthly Household Fund</option>
              </>
            ) : (
              <>
                <option value="Home Biz Order">Home Biz Order</option>
                <option value="Ingredients Cost">Ingredients Cost</option>
                <option value="Packaging & Delivery">Packaging & Delivery</option>
              </>
            )}
          </select>

          {ledgerTab === 'business' && entryType === 'income' && (
            <div className="grid grid-cols-2 gap-2">
              <input
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Customer name"
                className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
              />
              <select
                value={orderStatus}
                onChange={(e) =>
                  setOrderStatus(e.target.value as 'pending' | 'delivered' | 'paid')
                }
                className="min-h-[44px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-800 dark:text-slate-200"
              >
                <option value="pending">Pending</option>
                <option value="delivered">Delivered</option>
                <option value="paid">Paid</option>
              </select>
            </div>
          )}

          <button
            type="submit"
            className="w-full min-h-[44px] rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Save Entry
          </button>
        </form>

        {/* Entries Table / List */}
        <div className="lg:col-span-8 p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <h2 className="text-base font-bold text-slate-900 dark:text-white mb-4">
            {ledgerTab === 'business'
              ? 'Recent Orders & Costs'
              : 'Recent Household Transactions'}
          </h2>

          {loading ? (
            <div className="space-y-2">
              <div className="h-12 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse" />
              <div className="h-12 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse" />
            </div>
          ) : entries.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
              No entries logged yet. Add your first transaction on the left.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {entries.map((item) => (
                <div
                  key={item.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {item.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {item.entryDate} · {item.category}
                      {item.customerName ? ` · Customer: ${item.customerName}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    {item.ledgerType === 'business' && item.orderStatus && (
                      <select
                        value={item.orderStatus}
                        onChange={(e) => handleUpdateOrderStatus(item.id, e.target.value)}
                        className="min-h-[34px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-700 dark:text-slate-200"
                      >
                        <option value="pending">Pending</option>
                        <option value="delivered">Delivered</option>
                        <option value="paid">Paid</option>
                      </select>
                    )}
                    <span
                      className={`text-sm font-mono font-bold tabular-nums ${
                        item.entryType === 'income'
                          ? 'text-teal-700 dark:text-teal-400'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {item.entryType === 'income' ? '+' : '-'}
                      {item.amountMmk.toLocaleString()} MMK
                    </span>
                    <button
                      onClick={() => handleDelete(item.id)}
                      aria-label="Delete finance entry"
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-400 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
