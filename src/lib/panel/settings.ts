// Ajustes del negocio: lectura y limpieza de los formularios (sin base de datos, fácil de probar).
import { normalizePhone, PHONE_ERRORS } from '../phone.ts';
import { cleanPayments, PAYMENT_METHODS, type Payments } from '../store/payments.ts';

export const SETTINGS_ERRORS: Record<string, string> = {
  empty: PHONE_ERRORS.empty,
  too_short: PHONE_ERRORS.too_short,
  too_long: PHONE_ERRORS.too_long,
  tasa: 'La tasa debe ser un número mayor que 0. Ejemplo: 54,50.',
  guardar: 'No se pudo guardar. Intenta de nuevo.',
  info: 'La información para el asistente no puede pasar de 1500 caracteres.',
};

export const AI_INFO_MAX = 1500;

type FormLike = { get(k: string): unknown; getAll(k: string): unknown[] };
const str = (v: unknown): string => (typeof v === 'string' ? v : '');

/** "1.234,50" (coma decimal) o "54.50" (punto decimal) → número, o null. */
export function parseRate(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s);
  return Number.isFinite(n) && n > 0 && n < 100_000_000 ? Math.round(n * 100) / 100 : null;
}

export interface BusinessValues { whatsapp_number: string; show_bs: boolean; rate_mode: 'auto' | 'manual'; manual_rate?: number }

export function parseBusinessForm(f: FormLike): { values: BusinessValues } | { error: string } {
  const phone = normalizePhone(str(f.get('whatsapp')));
  if (!phone.ok) return { error: phone.reason };
  if (phone.digits.length < 10) return { error: 'too_short' };
  const rate_mode = f.get('rate_mode') === 'manual' ? 'manual' : 'auto';
  const values: BusinessValues = { whatsapp_number: phone.digits, show_bs: f.get('show_bs') === 'on', rate_mode };
  if (rate_mode === 'manual') {
    const rate = parseRate(str(f.get('manual_rate')));
    if (rate === null) return { error: 'tasa' };
    values.manual_rate = rate;
  }
  return { values };
}

export function parsePaymentsForm(f: FormLike): Payments {
  return cleanPayments({
    methods: f.getAll('methods').filter((m): m is string => typeof m === 'string' && m in PAYMENT_METHODS),
    note: str(f.get('note')),
    showCart: f.get('show_cart') === 'on',
  });
}

export function parseAssistantForm(f: FormLike): { values: { ai_info: string | null; ai_share_sales: boolean } } | { error: string } {
  const info = str(f.get('ai_info')).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim();
  if (info.length > AI_INFO_MAX) return { error: 'info' };
  return { values: { ai_info: info || null, ai_share_sales: f.get('ai_share_sales') === 'on' } };
}

/** 584125551234 → "0412 555 1234" para mostrarlo en el campo. */
export function phoneForInput(digits: string | null | undefined): string {
  const d = String(digits ?? '');
  if (!/^58\d{10}$/.test(d)) return d;
  const r = d.slice(2);
  return `0${r.slice(0, 3)} ${r.slice(3, 6)} ${r.slice(6)}`;
}
