import React from 'react';
import type { DashboardSummary } from '../types/api';
import { formatMoney } from '../utils/format';

interface KpiStripProps {
  summary: DashboardSummary;
  onQuickFilter: (currency: 'USD' | 'CAD' | '', risk: 'High' | '') => void;
}

export const KpiStrip: React.FC<KpiStripProps> = ({ summary, onQuickFilter }) => {
  const highRiskPct =
    summary.pendingInvoicesCount > 0
      ? ((summary.highRiskInvoicesCount / summary.pendingInvoicesCount) * 100).toFixed(1)
      : '0.0';

  return (
    <section aria-label="Executive Receivables KPIs" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-6 gap-4">
      {/* 1. Outstanding USD */}
      <button
        type="button"
        onClick={() => onQuickFilter('USD', '')}
        className="text-left bg-white border border-slate-200 rounded-xl p-5 hover:border-teal-500 transition-colors cursor-pointer"
      >
        <p className="text-xs font-medium text-slate-500">Outstanding (USD)</p>
        <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900 tracking-tight">
          {formatMoney(summary.outstandingUSD, 'USD', true)}
        </p>
        <p className="mt-1.5 text-xs text-slate-500 font-mono tabular-nums">
          {summary.pendingUSDCount.toLocaleString()} open · {formatMoney(summary.overdueAmountUSD, 'USD', true)} overdue
        </p>
      </button>

      {/* 2. Outstanding CAD */}
      <button
        type="button"
        onClick={() => onQuickFilter('CAD', '')}
        className="text-left bg-white border border-slate-200 rounded-xl p-5 hover:border-teal-500 transition-colors cursor-pointer"
      >
        <p className="text-xs font-medium text-slate-500">Outstanding (CAD)</p>
        <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900 tracking-tight">
          {formatMoney(summary.outstandingCAD, 'CAD', true)}
        </p>
        <p className="mt-1.5 text-xs text-slate-500 font-mono tabular-nums">
          {summary.pendingCADCount.toLocaleString()} open · {formatMoney(summary.overdueAmountCAD, 'CAD', true)} overdue
        </p>
      </button>

      {/* 3. Pending Invoices */}
      <button
        type="button"
        onClick={() => onQuickFilter('', '')}
        className="text-left bg-white border border-slate-200 rounded-xl p-5 hover:border-teal-500 transition-colors cursor-pointer"
      >
        <p className="text-xs font-medium text-slate-500">Pending Invoices</p>
        <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900 tracking-tight">
          {summary.pendingInvoicesCount.toLocaleString()}
        </p>
        <p className="mt-1.5 text-xs text-slate-500 font-mono tabular-nums">
          {summary.overdueInvoicesCount.toLocaleString()} past due as of {summary.referenceDate}
        </p>
      </button>

      {/* 4. High-Risk Invoices */}
      <button
        type="button"
        onClick={() => onQuickFilter('', 'High')}
        className="text-left bg-white border border-slate-200 rounded-xl p-5 hover:border-red-400 transition-colors cursor-pointer"
      >
        <p className="text-xs font-medium text-slate-500">High-Risk Invoices</p>
        <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-red-700 tracking-tight">
          {summary.highRiskInvoicesCount.toLocaleString()}
        </p>
        <p className="mt-1.5 text-xs text-slate-500 font-mono tabular-nums">
          {highRiskPct}% of pending · ≥70% delay risk
        </p>
      </button>

      {/* 5. Expected Collections */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <p className="text-xs font-medium text-slate-500">Expected Collections</p>
        <p className="mt-2 text-xl font-bold font-mono tabular-nums text-teal-700 tracking-tight">
          {formatMoney(summary.expectedCollectionsUSD, 'USD', true)}
        </p>
        <p className="mt-1.5 text-xs text-slate-600 font-mono tabular-nums">
          CAD: {formatMoney(summary.expectedCollectionsCAD, 'CAD', true)} · Risk-adjusted
        </p>
      </div>

      {/* 6. Next-Month Forecast */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <p className="text-xs font-medium text-slate-500">
          Next-Month ({summary.nextMonthLabel})
        </p>
        <p className="mt-2 text-xl font-bold font-mono tabular-nums text-slate-900 tracking-tight">
          {formatMoney(summary.nextMonthForecastUSD, 'USD', true)}
        </p>
        <p className="mt-1.5 text-xs text-slate-600 font-mono tabular-nums">
          CAD: {formatMoney(summary.nextMonthForecastCAD, 'CAD', true)} · ML predicted
        </p>
      </div>
    </section>
  );
};
