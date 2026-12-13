import React from 'react';
import { ChevronLeft, ChevronRight, Eye, Mail, Search, X } from 'lucide-react';
import type { AgeingBucket, Currency, InvoiceRow, InvoicesPageResponse, RiskCategory } from '../types/api';
import { formatMoney, getRiskTextColor } from '../utils/format';

interface InvoiceDrilldownTableProps {
  data: InvoicesPageResponse | null;
  loading: boolean;
  currencyFilter: Currency | '';
  riskFilter: RiskCategory | '';
  bucketFilter: AgeingBucket | '';
  search: string;
  sortBy: string;
  sortDir: 'asc' | 'desc';
  draftingInvoiceId: string | null;
  onCurrencyChange: (val: Currency | '') => void;
  onRiskChange: (val: RiskCategory | '') => void;
  onBucketChange: (val: AgeingBucket | '') => void;
  onSearchChange: (val: string) => void;
  onSortChange: (col: string) => void;
  onPageChange: (page: number) => void;
  onClearFilters: () => void;
  onViewDetails: (invoice: InvoiceRow) => void;
  onSendReminder: (invoice: InvoiceRow) => void;
}

export const InvoiceDrilldownTable: React.FC<InvoiceDrilldownTableProps> = ({
  data,
  loading,
  currencyFilter,
  riskFilter,
  bucketFilter,
  search,
  sortBy,
  sortDir,
  draftingInvoiceId,
  onCurrencyChange,
  onRiskChange,
  onBucketChange,
  onSearchChange,
  onSortChange,
  onPageChange,
  onClearFilters,
  onViewDetails,
  onSendReminder,
}) => {
  const hasFilters = Boolean(currencyFilter || riskFilter || bucketFilter || search);

  const sortIndicator = (col: string) => {
    if (sortBy !== col) return '';
    return sortDir === 'asc' ? ' ↑' : ' ↓';
  };

  return (
    <section
      id="invoice-drilldown"
      aria-label="Pending Invoices Risk Table"
      className="bg-white border border-slate-200 rounded-xl overflow-hidden"
    >
      {/* Header & Controls */}
      <div className="p-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Pending Invoice Risk Schedule
            {currencyFilter ? ` — ${currencyFilter}` : ''}
            {riskFilter ? ` · ${riskFilter} Risk` : ''}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
            {data
              ? `${data.total.toLocaleString()} matching open invoices${
                  currencyFilter ? ` · Total ${formatMoney(data.totalAmount, currencyFilter)}` : ''
                }`
              : 'Loading pending invoices...'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search
              className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search customer or invoice..."
              aria-label="Search pending invoices"
              className="h-9 pl-8 pr-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-teal-600 w-52"
            />
          </div>

          <select
            aria-label="Filter by currency"
            value={currencyFilter}
            onChange={(e) => onCurrencyChange(e.target.value as Currency | '')}
            className="h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:border-teal-600"
          >
            <option value="">All Currencies</option>
            <option value="USD">USD Only</option>
            <option value="CAD">CAD Only</option>
          </select>

          <select
            aria-label="Filter by risk category"
            value={riskFilter}
            onChange={(e) => onRiskChange(e.target.value as RiskCategory | '')}
            className="h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:border-teal-600"
          >
            <option value="">All Risk Tiers</option>
            <option value="High">High Risk (≥70%)</option>
            <option value="Medium">Medium Risk (30–69%)</option>
            <option value="Low">Low Risk (&lt;30%)</option>
          </select>

          <select
            aria-label="Filter by ageing bucket"
            value={bucketFilter}
            onChange={(e) => onBucketChange(e.target.value as AgeingBucket | '')}
            className="h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:border-teal-600"
          >
            <option value="">All Ageing Buckets</option>
            <option value="Current">Current</option>
            <option value="1-30">1–30 Days</option>
            <option value="31-60">31–60 Days</option>
            <option value="61-90">61–90 Days</option>
            <option value="90+">90+ Days</option>
          </select>

          {hasFilters && (
            <button
              type="button"
              onClick={onClearFilters}
              className="h-9 px-2.5 inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded-lg cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reset</span>
            </button>
          )}
        </div>
      </div>

      {/* Responsive Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
              <th className="py-3 px-4">
                <button
                  type="button"
                  onClick={() => onSortChange('customerName')}
                  className="hover:text-slate-900 cursor-pointer"
                >
                  Customer Name{sortIndicator('customerName')}
                </button>
              </th>
              <th className="py-3 px-3">Customer ID</th>
              <th className="py-3 px-3">Invoice ID</th>
              <th className="py-3 px-3 text-right">
                <button
                  type="button"
                  onClick={() => onSortChange('amount')}
                  className="hover:text-slate-900 cursor-pointer"
                >
                  Amount{sortIndicator('amount')}
                </button>
              </th>
              <th className="py-3 px-3">Currency</th>
              <th className="py-3 px-3 text-right">
                <button
                  type="button"
                  onClick={() => onSortChange('riskScore')}
                  className="hover:text-slate-900 cursor-pointer"
                >
                  Risk Score{sortIndicator('riskScore')}
                </button>
              </th>
              <th className="py-3 px-3">
                <button
                  type="button"
                  onClick={() => onSortChange('dueDate')}
                  className="hover:text-slate-900 cursor-pointer"
                >
                  Due Date{sortIndicator('dueDate')}
                </button>
              </th>
              <th className="py-3 px-3">
                <button
                  type="button"
                  onClick={() => onSortChange('expectedPaymentDate')}
                  className="hover:text-slate-900 cursor-pointer"
                >
                  Expected Payment{sortIndicator('expectedPaymentDate')}
                </button>
              </th>
              <th className="py-3 px-4 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-xs">
            {loading && !data ? (
              Array.from({ length: 6 }).map((_, idx) => (
                <tr key={idx} className="h-11">
                  <td colSpan={9} className="px-4">
                    <div className="h-4 bg-slate-100 rounded animate-pulse w-full" />
                  </td>
                </tr>
              ))
            ) : !data || data.items.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-10 px-4 text-center text-slate-500">
                  No pending invoices match the active filters.
                </td>
              </tr>
            ) : (
              data.items.map((inv) => {
                const isDrafting = draftingInvoiceId === inv.invoiceId;
                const reminderLabel =
                  inv.reminderStatus === 'sent'
                    ? 'Sent'
                    : inv.reminderStatus === 'pending_approval'
                      ? 'Drafted'
                      : 'Send Reminder';

                return (
                  <tr
                    key={`${inv.invoiceId}-${inv.customerId}`}
                    className="hover:bg-slate-50/80 transition-colors"
                  >
                    <td className="py-3 px-4 font-medium text-slate-900 max-w-[200px] truncate">
                      {inv.customerName}
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-slate-600">
                      {inv.customerId}
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-slate-900">
                      {inv.invoiceId}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {formatMoney(inv.totalOpenAmount, inv.currency)}
                    </td>
                    <td className="py-3 px-3 font-mono text-slate-600">{inv.currency}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">
                      <span className={`font-semibold ${getRiskTextColor(inv.riskCategory)}`}>
                        {inv.riskScore.toFixed(1)}% · {inv.riskCategory}
                      </span>
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {inv.dueDate}
                      {inv.daysOverdue > 0 && (
                        <span className="ml-1.5 text-red-700">({inv.daysOverdue}d)</span>
                      )}
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {inv.expectedPaymentDate}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onViewDetails(inv)}
                          aria-label={`View details for invoice ${inv.invoiceId}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 hover:text-slate-900 transition-colors cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Details</span>
                        </button>
                        <button
                          type="button"
                          disabled={isDrafting || inv.reminderStatus === 'sent'}
                          onClick={() => onSendReminder(inv)}
                          aria-label={`Send reminder for invoice ${inv.invoiceId}`}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                            inv.reminderStatus === 'sent'
                              ? 'text-teal-800 bg-teal-50 border border-teal-200 cursor-default'
                              : 'text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50'
                          }`}
                        >
                          <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{isDrafting ? 'Drafting...' : reminderLabel}</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Footer */}
      {data && data.totalPages > 1 && (
        <div className="px-5 py-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
          <span className="font-mono tabular-nums">
            Page {data.page} of {data.totalPages} · Showing {data.items.length} of{' '}
            {data.total.toLocaleString()} invoices
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={data.page <= 1}
              onClick={() => onPageChange(data.page - 1)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Prev</span>
            </button>
            <button
              type="button"
              disabled={data.page >= data.totalPages}
              onClick={() => onPageChange(data.page + 1)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
            >
              <span>Next</span>
              <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
