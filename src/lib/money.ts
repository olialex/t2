import { DEFAULT_LOCALE } from './config.ts';

/** Postgres `numeric` puede llegar como string. */
export function toNumber(v: number | string | null | undefined): number {
  const n = typeof v === 'string' ? Number(v) : v ?? 0;
  return Number.isFinite(n) ? (n as number) : 0;
}

const nf = new Intl.NumberFormat(DEFAULT_LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** 12.5 → "$12,50" */
export const formatUsd = (v: number | string | null | undefined): string => `$${nf.format(toNumber(v))}`;

/** 1234.5 → "Bs. 1.234,50" */
export const formatBs = (v: number | string | null | undefined): string => `Bs. ${nf.format(toNumber(v))}`;

/** Solo para mostrar. El total que cuenta lo calcula el servidor. */
export function discounted(regular: number | string, percent: number | string): number {
  const r = toNumber(regular);
  const p = Math.min(100, Math.max(0, toNumber(percent)));
  return Math.round(r * (1 - p / 100) * 100) / 100;
}
