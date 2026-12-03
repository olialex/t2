// Qué filtros muestra el catálogo de cada tienda (Ajustes → Filtros). Se guarda en
// tenant_settings.content.filters. Si nunca se tocó, se muestra TODO.
import type { Filters, OptionFacet } from './types.ts';

export const GROUPS = ['cats', 'cols', 'show', 'price', 'stock'] as const;
export interface FilterConfig {
  hiddenGroups: string[];
  hiddenCats: string[];
  hiddenCols: string[];
  hiddenOptions: string[];
}

const slugOk = (s: unknown): s is string => typeof s === 'string' && /^[a-z0-9][a-z0-9-]{0,79}$/.test(s);
const nameOk = (s: unknown): s is string => typeof s === 'string' && s.length > 0 && s.length <= 60 && !/[\u0000-\u001f\u007f<>]/.test(s);
const uniq = (list: unknown, ok: (s: unknown) => boolean): string[] =>
  [...new Set((Array.isArray(list) ? list : []).filter(ok) as string[])].slice(0, 200);

export function cleanFilterConfig(raw: unknown): FilterConfig {
  const c = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const off = Array.isArray(c.hiddenGroups) ? c.hiddenGroups : [];
  return {
    hiddenGroups: GROUPS.filter((g) => off.includes(g)),
    hiddenCats: uniq(c.hiddenCats, slugOk),
    hiddenCols: uniq(c.hiddenCols, slugOk),
    hiddenOptions: uniq(c.hiddenOptions, nameOk),
  };
}

export interface FilterView<C, K> {
  cats: C[];
  cols: K[];
  options: OptionFacet[];
  show: boolean;
  price: boolean;
  stock: boolean;
  any: boolean;
}

/** Lo que está elegido en la URL se sigue mostrando, aunque esté oculto, para poder quitarlo. */
export function applyFilterConfig<C extends { slug: string }, K extends { slug: string }>(
  cfg: unknown,
  data: { cats: C[]; cols: K[]; options: OptionFacet[] },
  f: Filters,
): FilterView<C, K> {
  const c = cleanFilterConfig(cfg);
  const on = (g: string) => !c.hiddenGroups.includes(g);
  const lc = (s: string) => s.toLowerCase();
  const hiddenOpt = new Set(c.hiddenOptions.map(lc));
  const selectedOpt = new Set(Object.keys(f.options).map(lc));
  const view = {
    cats: on('cats') ? data.cats.filter((x) => !c.hiddenCats.includes(x.slug) || f.cats.includes(x.slug)) : [],
    cols: on('cols') ? data.cols.filter((x) => !c.hiddenCols.includes(x.slug) || f.cols.includes(x.slug)) : [],
    options: data.options.filter((g) => !hiddenOpt.has(lc(g.name)) || selectedOpt.has(lc(g.name))),
    show: on('show'),
    price: on('price'),
    stock: on('stock'),
    any: false,
  };
  view.any = view.cats.length > 0 || view.cols.length > 0 || view.options.length > 0 || view.show || view.price || view.stock;
  return view;
}
