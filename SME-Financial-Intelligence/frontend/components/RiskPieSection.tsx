import React from 'react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import type { Currency, RiskCategory, RiskSlice } from '../types/api';
import { formatMoney, getRiskDotColor } from '../utils/format';

interface RiskPieSectionProps {
  usdSlices: RiskSlice[];
  cadSlices: RiskSlice[];
  selectedCurrency: Currency | '';
  selectedRisk: RiskCategory | '';
  onSelectSlice: (currency: Currency, risk: RiskCategory) => void;
}

interface CurrencyPieCardProps {
  currency: Currency;
  title: string;
  slices: RiskSlice[];
  selectedCurrency: Currency | '';
  selectedRisk: RiskCategory | '';
  onSelectSlice: (currency: Currency, risk: RiskCategory) => void;
}

const CurrencyPieCard: React.FC<CurrencyPieCardProps> = ({
  currency,
  title,
  slices,
  selectedCurrency,
  selectedRisk,
  onSelectSlice,
}) => {
  const totalAmount = slices.reduce((s, x) => s + x.amount, 0);
  const totalCount = slices.reduce((s, x) => s + x.count, 0);

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col">
      <div className="flex items-baseline justify-between gap-4 mb-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">{title}</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Click any risk tier slice to inspect matching pending invoices below
          </p>
        </div>
        <div className="text-right shrink-0">
          <p className="text-sm font-bold font-mono tabular-nums text-slate-900">
            {formatMoney(totalAmount, currency, true)}
          </p>
          <p className="text-xs text-slate-500 font-mono tabular-nums">
            {totalCount.toLocaleString()} invoices
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center flex-1">
        <div className="md:col-span-6 h-56">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={slices}
                dataKey="amount"
                nameKey="label"
                cx="50%"
                cy="50%"
                innerRadius={54}
                outerRadius={88}
                paddingAngle={2}
                onClick={(_data, index) => {
                  const slice = slices[index];
                  if (slice) onSelectSlice(currency, slice.riskCategory);
                }}
                className="cursor-pointer outline-none"
              >
                {slices.map((slice) => {
                  const isActive =
                    selectedCurrency === currency && selectedRisk === slice.riskCategory;
                  return (
                    <Cell
                      key={slice.riskCategory}
                      fill={getRiskDotColor(slice.riskCategory)}
                      stroke={isActive ? '#0F172A' : '#FFFFFF'}
                      strokeWidth={isActive ? 3 : 2}
                    />
                  );
                })}
              </Pie>
              <Tooltip
                formatter={(value: unknown, _name: unknown, item: { payload?: RiskSlice }) => {
                  const amt = Number(value) || 0;
                  const count = item?.payload?.count ?? 0;
                  return [
                    `${formatMoney(amt, currency)} (${count.toLocaleString()} invoices)`,
                    item?.payload?.label ?? '',
                  ];
                }}
                contentStyle={{
                  backgroundColor: '#FFFFFF',
                  border: '1px solid #CBD5E1',
                  borderRadius: '8px',
                  fontSize: '12px',
                }}
              />
            </PieChart>
          </ResponsiveContainer>
        </div>

        {/* Accessible Clickable Risk Breakdown List */}
        <div className="md:col-span-6 space-y-2">
          {slices.map((slice) => {
            const isSelected =
              selectedCurrency === currency && selectedRisk === slice.riskCategory;
            return (
              <button
                key={slice.riskCategory}
                type="button"
                aria-label={`Filter ${currency} ${slice.riskCategory} Risk invoices`}
                onClick={() => onSelectSlice(currency, slice.riskCategory)}
                className={`w-full text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                  isSelected
                    ? 'border-slate-900 bg-slate-50'
                    : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: getRiskDotColor(slice.riskCategory) }}
                      aria-hidden="true"
                    />
                    {slice.label}
                  </span>
                  <span className="text-xs font-semibold font-mono tabular-nums text-slate-900">
                    {slice.percentage.toFixed(1)}%
                  </span>
                </div>
                <div className="mt-1 flex items-center justify-between text-xs text-slate-500 font-mono tabular-nums">
                  <span>{formatMoney(slice.amount, currency)}</span>
                  <span>{slice.count.toLocaleString()} inv</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export const RiskPieSection: React.FC<RiskPieSectionProps> = ({
  usdSlices,
  cadSlices,
  selectedCurrency,
  selectedRisk,
  onSelectSlice,
}) => {
  return (
    <section aria-label="Currency Risk Distribution" className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <CurrencyPieCard
        currency="USD"
        title="USD Receivables Risk Split"
        slices={usdSlices}
        selectedCurrency={selectedCurrency}
        selectedRisk={selectedRisk}
        onSelectSlice={onSelectSlice}
      />
      <CurrencyPieCard
        currency="CAD"
        title="CAD Receivables Risk Split"
        slices={cadSlices}
        selectedCurrency={selectedCurrency}
        selectedRisk={selectedRisk}
        onSelectSlice={onSelectSlice}
      />
    </section>
  );
};
