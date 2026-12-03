import type { Filters } from './types.ts';

export const SORTS: Record<string, string> = {
  default: 'Recomendados',
  trending: 'Tendencia (lo más visto)',
  best: 'Más vendidos',
  newest: 'Más recientes',
  price_asc: 'Precio: menor a mayor',
  price_desc: 'Precio: mayor a menor',
  name_asc: 'Nombre: A → Z',
  name_desc: 'Nombre: Z → A',
};
export const SHOWS: Record<string, string> = { featured: 'Destacados', trending: 'En tendencia', best: 'Más vendidos', new: 'Novedades' };
export const DEFAULT_TOP = 24;
const TOPS = [12, 24, 48, 100];

const SLUG = /^[a-z0-9-]{1,80}$/;
const clean = (v: unknown, max: number): string =>
  String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

function price(v: string | null): number | null {
  if (v == null || v.trim() === '') return null;
  const n = Number(v.replace(',', '.'));
  return Number.isFinite(n) && n >= 0 && n <= 1_000_000 ? Math.round(n * 100) / 100 : null;
}

/** Todo lo que llega por la URL es texto del usuario: aquí se valida antes de usarlo. */
export function parseFilters(params: URLSearchParams): Filters {
  let min = price(params.get('min'));
  let max = price(params.get('max'));
  if (min != null && max != null && min > max) [min, max] = [max, min];

  const options: Record<string, string[]> = {};
  for (const [key, value] of params) {
    if (!key.startsWith('o.')) continue;
    const name = clean(key.slice(2), 40);
    const val = clean(value, 60);
    if (!name || !val) continue;
    if (!(name in options) && Object.keys(options).length >= 12) continue;
    const list = (options[name] ??= []);
    if (list.length < 30 && !list.some((x) => x.toLowerCase() === val.toLowerCase())) list.push(val);
  }

  const sortRaw = params.get('sort') ?? '';
  const topRaw = Number(params.get('top'));
  const periodRaw = Number(params.get('period'));
  return {
    q: clean(params.get('q'), 60),
    cats: [...new Set(params.getAll('cat').filter((s) => SLUG.test(s)))].slice(0, 12),
    cols: [...new Set(params.getAll('col').filter((s) => SLUG.test(s)))].slice(0, 12),
    min,
    max,
    stock: params.get('stock') === '1',
    show: [...new Set(params.getAll('show').filter((s) => s in SHOWS))],
    period: [7, 30, 90].includes(periodRaw) ? periodRaw : null,
    top: TOPS.includes(topRaw) ? topRaw : null,
    options,
    sort: sortRaw in SORTS ? sortRaw : 'default',
    page: Math.max(1, Math.min(500, Number.parseInt(params.get('page') ?? '1', 10) || 1)),
  };
}

export function activeCount(f: Filters): number {
  return (
    (f.q ? 1 : 0) + f.cats.length + f.cols.length + (f.min != null || f.max != null ? 1 : 0) + (f.stock ? 1 : 0) +
    f.show.length + Object.values(f.options).reduce((n, l) => n + l.length, 0)
  );
}

/** Arma la URL con los filtros dados, siempre en el mismo orden. */
export function filtersHref(base: string, f: Filters): string {
  const p = new URLSearchParams();
  if (f.q) p.set('q', f.q);
  for (const c of f.cats) p.append('cat', c);
  for (const c of f.cols) p.append('col', c);
  if (f.min != null) p.set('min', String(f.min));
  if (f.max != null) p.set('max', String(f.max));
  if (f.stock) p.set('stock', '1');
  for (const s of f.show) p.append('show', s);
  const usesPeriod = f.show.some((s) => s !== 'featured') || f.sort === 'trending' || f.sort === 'best';
  if (f.period && usesPeriod) p.set('period', String(f.period));
  if (f.top && f.top !== DEFAULT_TOP && f.show.some((s) => s === 'trending' || s === 'best')) p.set('top', String(f.top));
  for (const [name, list] of Object.entries(f.options)) for (const v of list) p.append(`o.${name}`, v);
  if (f.sort && f.sort !== 'default') p.set('sort', f.sort);
  if (f.page > 1) p.set('page', String(f.page));
  const s = p.toString();
  return s ? `${base}?${s}` : base;
}

/** Quita una categoría/colección/etc. del filtro y vuelve a la página 1. */
export function without(f: Filters, patch: Partial<Filters>): Filters {
  return { ...f, ...patch, page: 1 };
}

/** Chips de filtros activos: [etiqueta, filtros sin ese valor]. */
export function activeChips(f: Filters, labelOf: (kind: 'cat' | 'col', slug: string) => string): Array<{ label: string; remove: Filters }> {
  const chips: Array<{ label: string; remove: Filters }> = [];
  if (f.q) chips.push({ label: `Búsqueda: ${f.q}`, remove: without(f, { q: '' }) });
  for (const c of f.cats) chips.push({ label: labelOf('cat', c), remove: without(f, { cats: f.cats.filter((x) => x !== c) }) });
  for (const c of f.cols) chips.push({ label: labelOf('col', c), remove: without(f, { cols: f.cols.filter((x) => x !== c) }) });
  if (f.min != null || f.max != null) {
    const label = f.min != null && f.max != null ? `$${f.min} – $${f.max}` : f.min != null ? `Desde $${f.min}` : `Hasta $${f.max}`;
    chips.push({ label, remove: without(f, { min: null, max: null }) });
  }
  if (f.stock) chips.push({ label: 'Solo disponibles', remove: without(f, { stock: false }) });
  for (const s of f.show) chips.push({ label: SHOWS[s] ?? s, remove: without(f, { show: f.show.filter((x) => x !== s) }) });
  for (const [name, list] of Object.entries(f.options)) {
    for (const v of list) {
      const rest = { ...f.options, [name]: list.filter((x) => x !== v) };
      if (!rest[name]!.length) delete rest[name];
      chips.push({ label: `${name}: ${v}`, remove: without(f, { options: rest }) });
    }
  }
  return chips;
}
