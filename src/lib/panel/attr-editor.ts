// Modelo del editor de características: convierte entre lo guardado (fields) y las filas que se editan.
// Es lógica pura (sin DOM) para poder probarla; el dibujo está en src/scripts/product-form.ts.
import type { BuyerField } from '../catalog/types.ts';
import { MAX_FIELDS, parseOptions } from './attributes.ts';

export type Kind = 'text' | 'select' | 'radio' | 'input';
export interface SwatchRow { name: string; color: string; soldOut: boolean }
export interface Row {
  name: string;
  kind: Kind;
  value: string; // dato fijo
  optionsText: string; // lista / botones (una por línea o separadas por coma)
  required: boolean;
  swatch: boolean; // solo kind=radio
  swatchRows: SwatchRow[];
}

export const newRow = (): Row => ({ name: '', kind: 'select', value: '', optionsText: '', required: false, swatch: false, swatchRows: [] });
export const DEFAULT_COLOR = '#888888';

const isKind = (k: string): k is Kind => k === 'text' || k === 'select' || k === 'radio' || k === 'input';

export function rowsFromFields(fields: BuyerField[] | undefined | null): Row[] {
  return (Array.isArray(fields) ? fields : []).filter((f) => f && isKind(f.kind)).map((f) => {
    const r = newRow();
    r.name = f.name ?? '';
    r.kind = f.kind as Kind;
    r.value = f.value ?? '';
    r.required = f.required === true;
    r.optionsText = (f.options ?? []).join('\n');
    if (f.kind === 'radio' && f.swatch) {
      r.swatch = true;
      const colors = f.colors ?? {};
      r.swatchRows = [
        ...(f.options ?? []).map((n) => ({ name: n, color: colors[n] ?? DEFAULT_COLOR, soldOut: false })),
        ...(f.soldOut ?? []).map((n) => ({ name: n, color: colors[n] ?? DEFAULT_COLOR, soldOut: true })),
      ];
    }
    return r;
  });
}

export function fieldsFromRows(rows: Row[]): BuyerField[] {
  return rows.map((r): BuyerField => {
    const base: BuyerField = { name: r.name.trim(), kind: r.kind };
    if (r.kind === 'text') return { ...base, value: r.value.trim() };
    const required = r.required;
    if (r.kind === 'input') return { ...base, required };
    if (r.kind === 'radio' && r.swatch) {
      const rowsOk = r.swatchRows.map((s) => ({ ...s, name: s.name.trim() })).filter((s) => s.name);
      const colors: Record<string, string> = {};
      for (const s of rowsOk) colors[s.name] = s.color;
      return { ...base, required, swatch: true, options: rowsOk.filter((s) => !s.soldOut).map((s) => s.name), soldOut: rowsOk.filter((s) => s.soldOut).map((s) => s.name), colors };
    }
    return { ...base, required, options: parseOptions(r.optionsText) };
  });
}

/** Mensajes para quien edita (uno por problema). Vacío = todo bien. */
export function validateRows(rows: Row[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  if (rows.length > MAX_FIELDS) out.push(`Máximo ${MAX_FIELDS} características por producto.`);
  rows.forEach((r, i) => {
    const n = i + 1;
    const name = r.name.trim();
    if (!name) { out.push(`Característica ${n}: escribe el nombre (por ejemplo, Talla).`); return; }
    if (seen.has(name.toLowerCase())) out.push(`Característica ${n}: el nombre "${name}" está repetido.`);
    seen.add(name.toLowerCase());
    if (r.kind === 'text' && !r.value.trim()) out.push(`"${name}": escribe el dato que se mostrará.`);
    if (r.kind === 'select' || (r.kind === 'radio' && !r.swatch)) {
      if (parseOptions(r.optionsText).length < 1) out.push(`"${name}": escribe al menos una opción.`);
    }
    if (r.kind === 'radio' && r.swatch) {
      const names = r.swatchRows.map((s) => s.name.trim()).filter(Boolean);
      if (!r.swatchRows.some((s) => s.name.trim() && !s.soldOut)) out.push(`"${name}": agrega al menos un color disponible.`);
      if (new Set(names.map((x) => x.toLowerCase())).size !== names.length) out.push(`"${name}": hay colores con el mismo nombre.`);
    }
  });
  return out;
}
