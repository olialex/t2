// Reglas de Ofertas (puro). Los precios los calcula SIEMPRE la base de datos (apply_offer / end_offer).
import { isUuid } from './products.ts';

export const OFFER_ERRORS: Record<string, string> = {
  sin_productos: 'Elige al menos un producto.',
  porcentaje: 'El descuento debe ser un número entero entre 1 y 90.',
  fecha: 'La fecha de fin debe ser futura (hora de Venezuela).',
  guardar: 'No se pudo guardar. Revisa que la migración de ofertas esté aplicada.',
};
export const MAX_OFFER_IDS = 500;
export const PERCENT_SHORTCUTS = [10, 15, 20, 25, 30, 50];

/** "2026-12-24T18:00" (hora de Venezuela, UTC-4) → ISO en UTC. null si es inválida o ya pasó. */
export function venezuelaToIso(local: string, now: number = Date.now()): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local)) return null;
  const d = new Date(`${local}:00-04:00`);
  return Number.isNaN(d.getTime()) || d.getTime() <= now ? null : d.toISOString();
}

type FormLike = { get(name: string): unknown; getAll(name: string): unknown[] };

export type OfferInput =
  | { kind: 'apply'; ids: string[]; percent: number; ends: string | null }
  | { kind: 'end'; ids: string[] }
  | { error: string };

export function parseOfferForm(form: FormLike, now: number = Date.now()): OfferInput {
  const ids = [...new Set(form.getAll('ids').map(String).filter(isUuid))].slice(0, MAX_OFFER_IDS);
  if (!ids.length) return { error: 'sin_productos' };
  if (form.get('action') === 'end') return { kind: 'end', ids };

  const raw = String(form.get('percent') ?? '').trim();
  const percent = /^\d{1,2}$/.test(raw) ? Number(raw) : NaN;
  if (!Number.isInteger(percent) || percent < 1 || percent > 90) return { error: 'porcentaje' };

  const rawEnd = String(form.get('ends') ?? '').trim();
  let ends: string | null = null;
  if (rawEnd) {
    ends = venezuelaToIso(rawEnd, now);
    if (!ends) return { error: 'fecha' };
  }
  return { kind: 'apply', ids, percent, ends };
}

/** Vista previa del precio (solo para mostrar; el real lo calcula la base de datos igual). */
export const previewPrice = (regular: number, percent: number): number => Math.max(0.01, Math.round(regular * (100 - percent)) / 100);

export function offerErrorKey(error: { message?: string } | null | undefined): string {
  const m = error?.message ?? '';
  if (m.includes('FECHA_INVALIDA')) return 'fecha';
  if (m.includes('PORCENTAJE')) return 'porcentaje';
  return 'guardar';
}
