import React, { useEffect, useState } from 'react';
import { Award, Calendar, Download, FileSpreadsheet, FileText, X } from 'lucide-react';
import type { AgeingReportData, Currency, ModelEvaluation } from '../types/api';
import { formatMoney, getRiskTextColor } from '../utils/format';

interface AgeingAndModelSectionProps {
  ageing: AgeingReportData;
  evaluations: ModelEvaluation[];
  bestModelName: string;
  onFetchAgeingByMonth: (month?: string | null) => Promise<{ ageing: AgeingReportData }>;
  onDownloadReport: (format: 'excel' | 'pdf', month?: string | null) => Promise<void>;
}

export const AgeingAndModelSection: React.FC<AgeingAndModelSectionProps> = ({
  ageing,
  evaluations,
  bestModelName,
  onFetchAgeingByMonth,
  onDownloadReport,
}) => {
  const [activeAgeing, setActiveAgeing] = useState<AgeingReportData>(ageing);
  const [selectedMonth, setSelectedMonth] = useState<string>('all');
  const [loadingMonth, setLoadingMonth] = useState(false);

  const [customerCurrency, setCustomerCurrency] = useState<Currency | 'ALL'>('ALL');
  const [downloadModalFormat, setDownloadModalFormat] = useState<'excel' | 'pdf' | null>(null);
  const [modalMonth, setModalMonth] = useState<string>('all');
  const [downloading, setDownloading] = useState<'excel' | 'pdf' | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Sync if underlying dataset changes
  useEffect(() => {
    setActiveAgeing(ageing);
    setSelectedMonth(ageing.selectedMonth ?? 'all');
  }, [ageing]);

  const handleMonthChange = async (monthVal: string) => {
    setSelectedMonth(monthVal);
    setError(null);
    if (monthVal === 'all') {
      setActiveAgeing(ageing);
      return;
    }
    setLoadingMonth(true);
    try {
      const res = await onFetchAgeingByMonth(monthVal);
      setActiveAgeing(res.ageing);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load monthly ageing data.');
    } finally {
      setLoadingMonth(false);
    }
  };

  const openDownloadPrompt = (format: 'excel' | 'pdf') => {
    setModalMonth(selectedMonth);
    setDownloadModalFormat(format);
    setError(null);
  };

  const handleConfirmDownload = async () => {
    if (!downloadModalFormat) return;
    const format = downloadModalFormat;
    setDownloading(format);
    setError(null);
    try {
      await onDownloadReport(format, modalMonth === 'all' ? null : modalMonth);
      setDownloadModalFormat(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Report download failed.');
    } finally {
      setDownloading(null);
    }
  };

  const filteredCustomers =
    customerCurrency === 'ALL'
      ? activeAgeing.customerBalances
      : activeAgeing.customerBalances.filter((c) => c.currency === customerCurrency);

  const availableMonths = ageing.availableMonths ?? [];

  return (
    <section aria-label="Ageing Report and ML Model Performance" className="space-y-8">
      {/* Ageing Report Header + Month Filter + Download Actions */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-6 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Accounts Receivable Ageing Report
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
              Period: {activeAgeing.selectedMonthLabel} · As of {activeAgeing.referenceDate} ·
              Generated {activeAgeing.generatedAt.slice(0, 10)}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Live Month Filter Dropdown */}
            <div className="inline-flex items-center gap-1.5 h-9 px-3 bg-slate-50 border border-slate-300 rounded-lg">
              <Calendar className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
              <label htmlFor="ageing-month-select" className="sr-only">
                Filter ageing report by month
              </label>
              <select
                id="ageing-month-select"
                value={selectedMonth}
                disabled={loadingMonth}
                onChange={(e) => void handleMonthChange(e.target.value)}
                className="text-xs font-medium text-slate-800 bg-transparent focus:outline-none cursor-pointer"
              >
                <option value="all">
                  All Months ({(ageing.usdTotals.invoiceCount + ageing.cadTotals.invoiceCount).toLocaleString()} inv)
                </option>
                {availableMonths.map((m) => (
                  <option key={m.month} value={m.month}>
                    {m.label} ({m.invoiceCount.toLocaleString()} inv)
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              disabled={downloading !== null}
              onClick={() => openDownloadPrompt('excel')}
              className="h-9 px-4 inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{downloading === 'excel' ? 'Generating Excel...' : 'Download Excel (.xlsx)'}</span>
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
            </button>

            <button
              type="button"
              disabled={downloading !== null}
              onClick={() => openDownloadPrompt('pdf')}
              className="h-9 px-4 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{downloading === 'pdf' ? 'Generating PDF...' : 'Download PDF (.pdf)'}</span>
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {error && (
          <div className="mx-6 mt-4 p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">
            {error}
          </div>
        )}

        {/* Ageing Bucket Table (USD & CAD side-by-side) */}
        <div className={`overflow-x-auto ${loadingMonth ? 'opacity-60' : ''}`}>
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                <th className="py-3 px-6">Ageing Bucket</th>
                <th className="py-3 px-4 text-right">USD Invoices</th>
                <th className="py-3 px-4 text-right">USD Balance</th>
                <th className="py-3 px-4 text-right">USD Share</th>
                <th className="py-3 px-4 text-right">CAD Invoices</th>
                <th className="py-3 px-6 text-right">CAD Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs font-mono tabular-nums">
              {activeAgeing.buckets.map((b) => {
                const usdPct =
                  activeAgeing.usdTotals.totalAmount > 0
                    ? (b.usdAmount / activeAgeing.usdTotals.totalAmount) * 100
                    : 0;
                const isSevere = b.bucket === '61-90' || b.bucket === '90+';
                return (
                  <tr key={b.bucket} className="hover:bg-slate-50/70">
                    <td
                      className={`py-3 px-6 font-sans font-semibold ${
                        isSevere ? 'text-red-700' : 'text-slate-900'
                      }`}
                    >
                      {b.bucket === 'Current' ? 'Current (Not Due)' : `${b.bucket} Days Overdue`}
                    </td>
                    <td className="py-3 px-4 text-right text-slate-700">
                      {b.usdCount.toLocaleString()}
                    </td>
                    <td className="py-3 px-4 text-right font-semibold text-slate-900">
                      {formatMoney(b.usdAmount, 'USD')}
                    </td>
                    <td className="py-3 px-4 text-right text-slate-600">{usdPct.toFixed(1)}%</td>
                    <td className="py-3 px-4 text-right text-slate-700">
                      {b.cadCount.toLocaleString()}
                    </td>
                    <td className="py-3 px-6 text-right font-semibold text-slate-900">
                      {formatMoney(b.cadAmount, 'CAD')}
                    </td>
                  </tr>
                );
              })}
              <tr className="bg-slate-100/80 font-bold text-slate-900 border-t border-slate-300">
                <td className="py-3.5 px-6 font-sans">
                  Total Pending Receivables ({activeAgeing.selectedMonthLabel})
                </td>
                <td className="py-3.5 px-4 text-right">
                  {activeAgeing.usdTotals.invoiceCount.toLocaleString()}
                </td>
                <td className="py-3.5 px-4 text-right">
                  {formatMoney(activeAgeing.usdTotals.totalAmount, 'USD')}
                </td>
                <td className="py-3.5 px-4 text-right">
                  {activeAgeing.usdTotals.totalAmount > 0 ? '100.0%' : '0.0%'}
                </td>
                <td className="py-3.5 px-4 text-right">
                  {activeAgeing.cadTotals.invoiceCount.toLocaleString()}
                </td>
                <td className="py-3.5 px-6 text-right">
                  {formatMoney(activeAgeing.cadTotals.totalAmount, 'CAD')}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Customer-Wise Ageing Balances */}
        <div className="p-6 border-t border-slate-200 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <h3 className="text-sm font-bold text-slate-900">
              Customer-Wise Balances — {activeAgeing.selectedMonthLabel} (Top{' '}
              {Math.min(20, filteredCustomers.length)})
            </h3>
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start sm:self-auto">
              {(['ALL', 'USD', 'CAD'] as const).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCustomerCurrency(c)}
                  className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${
                    customerCurrency === c
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {c === 'ALL' ? 'All' : c}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                  <th className="py-2.5 px-4">Customer</th>
                  <th className="py-2.5 px-3">Curr</th>
                  <th className="py-2.5 px-3 text-right">Total Balance</th>
                  <th className="py-2.5 px-3 text-right">Current</th>
                  <th className="py-2.5 px-3 text-right">1–30d</th>
                  <th className="py-2.5 px-3 text-right">31–60d</th>
                  <th className="py-2.5 px-3 text-right">61–90d</th>
                  <th className="py-2.5 px-3 text-right">90+d</th>
                  <th className="py-2.5 px-4 text-right">Avg Risk</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs font-mono tabular-nums">
                {filteredCustomers.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center font-sans text-slate-500">
                      No open invoices found for this currency in {activeAgeing.selectedMonthLabel}.
                    </td>
                  </tr>
                ) : (
                  filteredCustomers.slice(0, 20).map((c) => (
                    <tr key={`${c.customerId}-${c.currency}`} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-sans font-medium text-slate-900 max-w-[190px] truncate">
                        {c.customerName}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600">{c.currency}</td>
                      <td className="py-2.5 px-3 text-right font-semibold text-slate-900">
                        {formatMoney(c.totalBalance, c.currency)}
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-700">
                        {formatMoney(c.current, c.currency)}
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-700">
                        {formatMoney(c.days1to30, c.currency)}
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-700">
                        {formatMoney(c.days31to60, c.currency)}
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-700">
                        {formatMoney(c.days61to90, c.currency)}
                      </td>
                      <td className="py-2.5 px-3 text-right text-red-700">
                        {formatMoney(c.days90Plus, c.currency)}
                      </td>
                      <td
                        className={`py-2.5 px-4 text-right font-semibold ${getRiskTextColor(
                          c.highestRiskCategory
                        )}`}
                      >
                        {c.avgRiskScore.toFixed(1)}% {c.highestRiskCategory}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* ML Classifier Comparison Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-6 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              ML Payment Delay Classifier Comparison
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Trained on stratified 80/20 split of closed historical invoices; winning model saved
              to <code className="font-mono text-slate-700">model/saved_models/best_model.json</code>
            </p>
          </div>
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-800">
            <Award className="w-4 h-4 text-teal-700" aria-hidden="true" />
            <span>Active Model: {bestModelName}</span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                <th className="py-3 px-6">Classifier</th>
                <th className="py-3 px-4 text-right">Accuracy</th>
                <th className="py-3 px-4 text-right">Precision</th>
                <th className="py-3 px-4 text-right">Recall</th>
                <th className="py-3 px-4 text-right">F1 Score</th>
                <th className="py-3 px-4 text-right">ROC-AUC</th>
                <th className="py-3 px-6 text-right">Test Split</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs font-mono tabular-nums">
              {evaluations.map((m) => (
                <tr
                  key={m.modelName}
                  className={m.isBest ? 'bg-teal-50/40 font-semibold' : 'hover:bg-slate-50/70'}
                >
                  <td className="py-3 px-6 font-sans text-slate-900">
                    {m.modelName}
                    {m.isBest && (
                      <span className="ml-2 text-teal-700 text-[11px] font-semibold">
                        · Best Model
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right text-slate-800">
                    {(m.accuracy * 100).toFixed(2)}%
                  </td>
                  <td className="py-3 px-4 text-right text-slate-800">
                    {(m.precision * 100).toFixed(2)}%
                  </td>
                  <td className="py-3 px-4 text-right text-slate-800">
                    {(m.recall * 100).toFixed(2)}%
                  </td>
                  <td className="py-3 px-4 text-right text-slate-800">
                    {(m.f1 * 100).toFixed(2)}%
                  </td>
                  <td className="py-3 px-4 text-right text-teal-800 font-bold">
                    {(m.rocAuc * 100).toFixed(2)}%
                  </td>
                  <td className="py-3 px-6 text-right text-slate-500">
                    {m.testSamples.toLocaleString()} inv · {m.trainingTimeMs}ms
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Month Selection Modal for Downloading Ageing Report */}
      {downloadModalFormat && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="download-ageing-modal-title"
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                {downloadModalFormat === 'excel' ? (
                  <FileSpreadsheet className="w-4 h-4 text-teal-700" aria-hidden="true" />
                ) : (
                  <FileText className="w-4 h-4 text-slate-800" aria-hidden="true" />
                )}
                <h3 id="download-ageing-modal-title" className="text-sm font-bold text-slate-900">
                  Select Month for {downloadModalFormat === 'excel' ? 'Excel (.xlsx)' : 'PDF (.pdf)'} Ageing Report
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDownloadModalFormat(null)}
                aria-label="Close month selection modal"
                className="p-1 text-slate-400 hover:text-slate-700 rounded-md cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <p className="text-xs text-slate-600 leading-relaxed">
                Which month would you like to download the ageing report for? Choose the full
                portfolio or a specific invoice due month below.
              </p>

              <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
                <label
                  className={`flex items-center justify-between p-3 border rounded-lg cursor-pointer transition-colors ${
                    modalMonth === 'all'
                      ? 'border-teal-600 bg-teal-50/40'
                      : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <input
                      type="radio"
                      name="download-ageing-month"
                      value="all"
                      checked={modalMonth === 'all'}
                      onChange={() => setModalMonth('all')}
                      className="accent-teal-700"
                    />
                    <div>
                      <p className="text-xs font-semibold text-slate-900">
                        All Months (Full Portfolio)
                      </p>
                      <p className="text-[11px] font-mono tabular-nums text-slate-500">
                        {formatMoney(ageing.usdTotals.totalAmount, 'USD', true)} ·{' '}
                        {formatMoney(ageing.cadTotals.totalAmount, 'CAD', true)}
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] font-mono tabular-nums text-slate-600">
                    {(ageing.usdTotals.invoiceCount + ageing.cadTotals.invoiceCount).toLocaleString()} inv
                  </span>
                </label>

                {availableMonths.map((m) => (
                  <label
                    key={m.month}
                    className={`flex items-center justify-between p-3 border rounded-lg cursor-pointer transition-colors ${
                      modalMonth === m.month
                        ? 'border-teal-600 bg-teal-50/40'
                        : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <input
                        type="radio"
                        name="download-ageing-month"
                        value={m.month}
                        checked={modalMonth === m.month}
                        onChange={() => setModalMonth(m.month)}
                        className="accent-teal-700"
                      />
                      <div>
                        <p className="text-xs font-semibold text-slate-900">{m.label}</p>
                        <p className="text-[11px] font-mono tabular-nums text-slate-500">
                          {formatMoney(m.usdAmount, 'USD', true)} ·{' '}
                          {formatMoney(m.cadAmount, 'CAD', true)}
                        </p>
                      </div>
                    </div>
                    <span className="text-[11px] font-mono tabular-nums text-slate-600">
                      {m.invoiceCount.toLocaleString()} inv
                    </span>
                  </label>
                ))}
              </div>
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={downloading !== null}
                onClick={() => setDownloadModalFormat(null)}
                className="h-9 px-4 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={downloading !== null}
                onClick={() => void handleConfirmDownload()}
                className="h-9 px-4 inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {downloading
                    ? 'Generating...'
                    : `Download ${downloadModalFormat === 'excel' ? 'Excel' : 'PDF'}`}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
