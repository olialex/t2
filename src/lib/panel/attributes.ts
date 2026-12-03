// Características de producto, tal como se guardan en products.attributes: { fields: [...] }
//   text   → dato fijo que solo se muestra (Modelo: 3255sa)
//   select → lista desplegable: el cliente elige (Talla)
//   radio  → botones de opción (con swatch:true, muestras de color con colors y soldOut)
//   input  → el cliente escribe un texto (nombre para grabar)
import type { BuyerField } from '../catalog/types.ts';

export const FIELD_KINDS = {
  text: 'Dato fijo (solo se muestra)',
  select: 'Lista desplegable',
  radio: 'Botones de opción',
  input: 'Texto que escribe el cliente',
} as const;

export const MAX_FIELDS = 12;
export const MAX_OPTIONS = 30;

const clean = (v: unknown, max: number): string =>
  String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

const hex = (v: unknown): string | null => (/^#[0-9a-f]{6}$/i.test(String(v ?? '')) ? String(v).toLowerCase() : null);

/** "S, M, L" o una opción por línea → lista limpia y sin repetidos. */
export function parseOptions(raw: unknown): string[] {
  const list = Array.isArray(raw) ? raw : String(raw ?? '').split(/[\n,]/);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of list) {
    const o = clean(item, 40);
    const k = o.toLowerCase();
    if (!o || seen.has(k)) continue;
    seen.add(k);
    out.push(o);
    if (out.length >= MAX_OPTIONS) break;
  }
  return out;
}

/** Limpia UNA característica; null si no es válida. */
export function cleanField(raw: unknown): BuyerField | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const name = clean(r.name, 40);
  const kind = typeof r.kind === 'string' && r.kind in FIELD_KINDS ? r.kind : null;
  if (!name || !kind) return null;

  const field: BuyerField = { name, kind, options: [], value: '', required: false };
  if (kind === 'text') {
    field.value = clean(r.value, 120);
    if (!field.value) return null;
    return field;
  }
  field.required = r.required === true;
  if (kind === 'input') return field;

  field.options = parseOptions(r.options);
  if (field.options.length < 1) return null;

  if (kind === 'radio' && r.swatch === true) {
    const src = r.colors && typeof r.colors === 'object' ? (r.colors as Record<string, unknown>) : {};
    const colors: Record<string, string> = {};
    for (const o of field.options) {
      const h = hex(src[o]);
      if (!h) return null; // cada opción necesita su color
      colors[o] = h;
    }
    const have = new Set(field.options.map((o) => o.toLowerCase()));
    const soldOut = parseOptions(r.soldOut).filter((n) => !have.has(n.toLowerCase()) && hex(src[n]));
    for (const n of soldOut) colors[n] = hex(src[n])!;
    field.swatch = true;
    field.colors = colors;
    field.soldOut = soldOut;
  }
  return field;
}

/** Lista completa: máximo 12, sin nombres repetidos. */
export function cleanFields(raw: unknown): BuyerField[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: BuyerField[] = [];
  for (const item of raw) {
    const f = cleanField(item);
    if (!f || seen.has(f.name.toLowerCase())) continue;
    seen.add(f.name.toLowerCase());
    out.push(f);
    if (out.length >= MAX_FIELDS) break;
  }
  return out;
}
