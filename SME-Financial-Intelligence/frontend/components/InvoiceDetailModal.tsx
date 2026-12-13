import React from 'react';
import { Mail, X } from 'lucide-react';
import type { InvoiceDetailResponse } from '../types/api';
import { formatMoney, getRiskTextColor } from '../utils/format';

interface InvoiceDetailModalProps {
  detail: InvoiceDetailResponse | null;
  loading: boolean;
  drafting: boolean;
  onClose: () => void;
  onDraftReminder: (invoiceId: string) => void;
}

export const InvoiceDetailModal: React.FC<InvoiceDetailModalProps> = ({
  detail,
  loading,
  drafting,
  onClose,
  onDraftReminder,
}) => {
  if (!detail && !loading) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="invoice-detail-title"
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 id="invoice-detail-title" className="text-base font-bold text-slate-900">
              {detail ? `Invoice #${detail.invoice.invoiceId}` : 'Loading Invoice Details...'}
            </h2>
            {detail && (
              <p className="text-xs text-slate-500 mt-0.5">
                {detail.invoice.customerName} · Customer ID {detail.invoice.customerId}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close invoice details"
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {loading || !detail ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Loading invoice prediction and customer payment profile...
          </div>
        ) : (
          <div className="p-6 space-y-6">
            {/* Key Metrics Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-5 border-b border-slate-200">
              <div>
                <p className="text-xs text-slate-500">Invoice Amount</p>
                <p className="mt-1 text-base font-bold font-mono tabular-nums text-slate-900">
                  {formatMoney(detail.invoice.totalOpenAmount, detail.invoice.currency)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Delay Probability</p>
                <p
                  className={`mt-1 text-base font-bold font-mono tabular-nums ${getRiskTextColor(
                    detail.invoice.riskCategory
                  )}`}
                >
                  {detail.invoice.riskScore.toFixed(1)}% ({detail.invoice.riskCategory})
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Contractual Due</p>
                <p className="mt-1 text-sm font-semibold font-mono tabular-nums text-slate-900">
                  {detail.invoice.dueDate}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">ML Expected Payment</p>
                <p className="mt-1 text-sm font-semibold font-mono tabular-nums text-teal-700">
                  {detail.invoice.expectedPaymentDate}
                </p>
              </div>
            </div>

            {/* Structured Attributes */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs">
              <div className="space-y-2.5">
                <h3 className="text-xs font-bold text-slate-900">Invoice Attributes</h3>
                <dl className="space-y-1.5">
                  <div className="flex justify-between">
                    <dt className="text-slate-500">Business Code</dt>
                    <dd className="font-mono text-slate-900">{detail.invoice.businessCode}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-slate-500">Posting Date</dt>
                    <dd className="font-mono tabular-nums text-slate-900">
                      {detail.invoice.postingDate}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-slate-500">Payment Terms</dt>
                    <dd className="font-mono text-slate-900">
                      {detail.invoice.paymentTerms} ({detail.invoice.termDays}d)
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-slate-500">Ageing Status (as of {detail.referenceDate})</dt>
                    <dd className="font-mono text-slate-900">
                      {detail.invoice.daysOverdue > 0
                        ? `${detail.invoice.daysOverdue}d overdue (${detail.invoice.ageingBucket})`
                        : 'Current'}
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="space-y-2.5">
                <h3 className="text-xs font-bold text-slate-900">Customer Historical Behavior</h3>
                <dl className="space-y-1.5">
                  <div className="flex justify-between">
                    <dt className="text-slate-500">Closed Historical Invoices</dt>
                    <dd className="font-mono tabular-nums text-slate-900">
                      {detail.customerProfile.totalHistoricalClosed.toLocaleString()}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-slate-500">Historical Late Rate</dt>
                    <dd className="font-mono tabular-nums text-slate-900">
                      {detail.customerProfile.historicalDelayRatePct !== null
                        ? `${detail.customerProfile.historicalDelayRatePct}%`
                        : 'No prior closed invoices'}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-slate-500">Average Delay Days</dt>
                    <dd className="font-mono tabular-nums text-slate-900">
                      {detail.customerProfile.avgHistoricalDelayDays !== null
                        ? `${detail.customerProfile.avgHistoricalDelayDays} days`
                        : '—'}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-slate-500">Total Open ({detail.invoice.currency})</dt>
                    <dd className="font-mono tabular-nums font-semibold text-slate-900">
                      {formatMoney(
                        detail.customerProfile.openBalanceSameCurrency,
                        detail.invoice.currency
                      )}{' '}
                      ({detail.customerProfile.openInvoiceCountSameCurrency})
                    </dd>
                  </div>
                </dl>
              </div>
            </div>

            {/* Receivables Agent Policy */}
            <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div className="text-xs">
                <p className="font-semibold text-slate-900">Receivables Agent Policy</p>
                <p className="text-slate-600 mt-0.5">{detail.policy.policyLabel}</p>
                {detail.existingReminder && (
                  <p className="text-teal-700 font-medium mt-1">
                    Existing reminder status: {detail.existingReminder.status.replace('_', ' ')} (Scheduled{' '}
                    {detail.existingReminder.scheduledDate})
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  disabled={drafting || detail.existingReminder?.status === 'sent'}
                  onClick={() => onDraftReminder(detail.invoice.invoiceId)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
                >
                  <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {drafting
                      ? 'Generating AI Draft...'
                      : detail.existingReminder
                        ? 'Open in Receivables Agent'
                        : 'Draft AI Reminder'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
