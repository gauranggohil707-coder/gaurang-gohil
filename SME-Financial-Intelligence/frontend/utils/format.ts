import type { Currency, RiskCategory } from '../types/api';

export function formatMoney(amount: number, currency: Currency, compact = false): string {
  const prefix = currency === 'USD' ? '$' : 'C$';
  if (compact) {
    const abs = Math.abs(amount);
    if (abs >= 1_000_000_000) return `${prefix}${(amount / 1_000_000_000).toFixed(2)}B`;
    if (abs >= 1_000_000) return `${prefix}${(amount / 1_000_000).toFixed(2)}M`;
    if (abs >= 1_000) return `${prefix}${(amount / 1_000).toFixed(1)}K`;
  }
  return `${prefix}${amount.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatMoneyShort(amount: number, currency: Currency): string {
  const prefix = currency === 'USD' ? '$' : 'C$';
  const abs = Math.abs(amount);
  if (abs >= 1_000_000) return `${prefix}${(amount / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${prefix}${(amount / 1_000).toFixed(0)}K`;
  return `${prefix}${amount.toFixed(0)}`;
}

export function formatPercent(ratio: number, isAlreadyPercent = false): string {
  const val = isAlreadyPercent ? ratio : ratio * 100;
  return `${val.toFixed(1)}%`;
}

export function formatDateReadable(iso: string | null | undefined): string {
  if (!iso) return '—';
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return iso;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const m = Number(match[2]) - 1;
  return `${months[m] ?? match[2]} ${Number(match[3])}, ${match[1]}`;
}

export function getRiskTextColor(category: RiskCategory): string {
  if (category === 'High') return 'text-red-700';
  if (category === 'Medium') return 'text-amber-700';
  return 'text-teal-700';
}

export function getRiskDotColor(category: RiskCategory): string {
  if (category === 'High') return '#DC2626';
  if (category === 'Medium') return '#D97706';
  return '#0D9488';
}
