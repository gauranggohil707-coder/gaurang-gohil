import React, { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Info } from 'lucide-react';
import type { Currency, CurrencyForecastReport } from '../types/api';
import { formatMoney, formatMoneyShort } from '../utils/format';

interface ForecastingSectionProps {
  forecastUSD: CurrencyForecastReport;
  forecastCAD: CurrencyForecastReport;
}

export const ForecastingSection: React.FC<ForecastingSectionProps> = ({
  forecastUSD,
  forecastCAD,
}) => {
  const [currency, setCurrency] = useState<Currency>('USD');
  const active = currency === 'USD' ? forecastUSD : forecastCAD;

  const chartSeries = active.monthly.map((m) => ({
    ...m,
    historicalCollections: m.historicalCollections > 0 ? m.historicalCollections : null,
    expectedCollections: m.expectedCollections > 0 ? m.expectedCollections : null,
    predictedCollections: m.predictedCollections > 0 ? m.predictedCollections : null,
  }));

  return (
    <section aria-label="Monthly Cash Flow Forecasting" className="space-y-6">
      {/* Header + USD / CAD Segmented Selector */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            Monthly Cash Flow &amp; Collections Forecast
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Historical collections, due-date expected inflows, ML-predicted collections, and invoice
            demand tracked separately by currency.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Forecast currency selector"
          className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start sm:self-auto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={currency === 'USD'}
            onClick={() => setCurrency('USD')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              currency === 'USD'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            USD Ledger
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={currency === 'CAD'}
            onClick={() => setCurrency('CAD')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              currency === 'CAD'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            CAD Ledger
          </button>
        </div>
      </div>

      {/* Mandatory Receivables-Only Scope Disclosure */}
      <div className="bg-slate-100/90 border border-slate-200 rounded-xl px-4 py-3 flex items-start gap-3 text-xs text-slate-700">
        <Info className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" aria-hidden="true" />
        <p>{active.receivablesOnlyNotice}</p>
      </div>

      {/* Forecast Highlights Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Peak Demand Month ({currency})</p>
          <p className="mt-1.5 text-base font-bold text-slate-900">
            {active.peakDemandMonth?.label ?? '—'}
          </p>
          <p className="mt-1 text-xs font-mono tabular-nums text-slate-600">
            {active.peakDemandMonth
              ? `${formatMoney(active.peakDemandMonth.amount, currency, true)} · ${active.peakDemandMonth.count.toLocaleString()} inv`
              : 'No data'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Lowest Demand Month ({currency})</p>
          <p className="mt-1.5 text-base font-bold text-slate-900">
            {active.lowestDemandMonth?.label ?? '—'}
          </p>
          <p className="mt-1 text-xs font-mono tabular-nums text-slate-600">
            {active.lowestDemandMonth
              ? `${formatMoney(active.lowestDemandMonth.amount, currency, true)} · ${active.lowestDemandMonth.count.toLocaleString()} inv`
              : 'No data'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Next-Month Expected vs Predicted</p>
          <p className="mt-1.5 text-base font-bold font-mono tabular-nums text-teal-700">
            {formatMoney(active.nextMonthPredicted, currency, true)}
          </p>
          <p className="mt-1 text-xs font-mono tabular-nums text-slate-600">
            Due-date expected: {formatMoney(active.nextMonthExpected, currency, true)}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Historical Monthly Average ({currency})</p>
          <p className="mt-1.5 text-base font-bold font-mono tabular-nums text-slate-900">
            {formatMoney(active.avgMonthlyHistorical, currency, true)}
          </p>
          <p className="mt-1 text-xs text-slate-600">
            Settled monthly baseline
          </p>
        </div>
      </div>

      {/* Main Monthly Collections Chart */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="mb-4">
          <h3 className="text-sm font-bold text-slate-900">
            {currency} Historical, Expected &amp; ML-Predicted Collections
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Compares settled cash inflows against contractual due-date expectations and ML-adjusted
            collection timing.
          </p>
        </div>
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chartSeries} margin={{ top: 10, right: 16, left: 8, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: '#475569' }}
                axisLine={{ stroke: '#CBD5E1' }}
                tickLine={false}
              />
              <YAxis
                tickFormatter={(v) => formatMoneyShort(Number(v), currency)}
                tick={{ fontSize: 11, fill: '#475569' }}
                axisLine={false}
                tickLine={false}
                width={68}
              />
              <Tooltip
                formatter={(val: unknown, name: unknown) => [
                  formatMoney(Number(val) || 0, currency),
                  String(name),
                ]}
                contentStyle={{
                  backgroundColor: '#FFFFFF',
                  border: '1px solid #CBD5E1',
                  borderRadius: '8px',
                  fontSize: '12px',
                }}
              />
              <Legend wrapperStyle={{ fontSize: '12px' }} />
              <Bar
                dataKey="historicalCollections"
                name="Historical Settled"
                fill="#0F172A"
                radius={[3, 3, 0, 0]}
                isAnimationActive={false}
              />
              <Bar
                dataKey="expectedCollections"
                name="Expected (Due Date)"
                fill="#94A3B8"
                radius={[3, 3, 0, 0]}
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="predictedCollections"
                name="ML-Predicted Collections"
                stroke="#0D9488"
                strokeWidth={2.5}
                dot={{ r: 3.5, fill: '#0D9488' }}
                connectNulls={false}
                isAnimationActive={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Full-Width Invoice Demand Chart */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <h3 className="text-sm font-bold text-slate-900">
          {currency} Monthly Invoice Demand Volume
        </h3>
        <p className="text-xs text-slate-500 mt-0.5 mb-4">
          Total invoiced volume posted per month highlighting peak and low seasonal cycles.
        </p>
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={active.monthly} margin={{ top: 8, right: 16, left: 8, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: '#475569' }}
                axisLine={{ stroke: '#CBD5E1' }}
                tickLine={false}
              />
              <YAxis
                tickFormatter={(v) => formatMoneyShort(Number(v), currency)}
                tick={{ fontSize: 11, fill: '#475569' }}
                axisLine={false}
                tickLine={false}
                width={68}
              />
              <Tooltip
                formatter={(val: unknown) => [
                  formatMoney(Number(val) || 0, currency),
                  'Invoice Demand',
                ]}
                contentStyle={{
                  backgroundColor: '#FFFFFF',
                  border: '1px solid #CBD5E1',
                  borderRadius: '8px',
                  fontSize: '12px',
                }}
              />
              <Bar
                dataKey="invoiceDemandAmount"
                name="Invoice Demand"
                fill="#0D9488"
                radius={[3, 3, 0, 0]}
                isAnimationActive={false}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </section>
  );
};
