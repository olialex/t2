// Ajustes de la tienda que se guardan dentro de tenant_settings.content: secciones de inicio, filtros y ubicaciones.
// Todo se limpia aquí antes de guardarse y se conserva el resto de claves de content.
import { GROUPS, cleanFilterConfig, type FilterConfig } from '../catalog/filter-config.ts';
import { HOME_SECTIONS, cleanHome, type HomeConfig, type HomeSection } from '../store/home.ts';
import { cleanLocations, MAX_LOCATIONS, type Location } from '../store/locations.ts';

type FormLike = { get(k: string): unknown; getAll(k: string): unknown[] };
const strings = (f: FormLike, k: string): string[] => f.getAll(k).filter((v): v is string => typeof v === 'string');
const obj = (c: unknown): Record<string, unknown> => (c && typeof c === 'object' && !Array.isArray(c) ? { ...(c as Record<string, unknown>) } : {});

// ── Secciones de inicio ──
/** Cada sección trae su posición (1-4) y si se muestra. Se ordena por posición y, si empatan, por el orden de siempre. */
export function parseHomeForm(f: FormLike): HomeConfig {
  const shown = new Set(strings(f, 'show'));
  const pos = (s: HomeSection) => { const n = Number(f.get(`pos_${s}`)); return Number.isFinite(n) ? n : 99; };
  const order = [...HOME_SECTIONS].sort((a, b) => pos(a) - pos(b) || HOME_SECTIONS.indexOf(a) - HOME_SECTIONS.indexOf(b));
  return cleanHome({ order, hidden: HOME_SECTIONS.filter((s) => !shown.has(s)) });
}
export const applyHome = (content: unknown, h: HomeConfig) => ({ ...obj(content), home: h });
export const readHome = (content: unknown): HomeConfig => cleanHome(obj(content).home);

// ── Filtros del catálogo ──
/** Lo MARCADO se muestra. Lo desmarcado se guarda como oculto; la lista completa viaja en campos ocultos (*_all). */
export function parseFiltersForm(f: FormLike): FilterConfig {
  const hiddenOf = (all: string, shown: string) => {
    const on = new Set(strings(f, shown));
    return strings(f, all).filter((x) => !on.has(x));
  };
  const on = new Set(strings(f, 'group'));
  return cleanFilterConfig({
    hiddenGroups: GROUPS.filter((g) => !on.has(g)),
    hiddenCats: hiddenOf('cat_all', 'cat'),
    hiddenCols: hiddenOf('col_all', 'col'),
    hiddenOptions: hiddenOf('opt_all', 'opt'),
  });
}
export const applyFilters = (content: unknown, cfg: FilterConfig) => ({ ...obj(content), filters: cfg });
export const readFilters = (content: unknown): FilterConfig => cleanFilterConfig(obj(content).filters);

// ── Ubicaciones ──
export function parseLocationsForm(f: FormLike): Location[] {
  const names = strings(f, 'loc_name'), addr = strings(f, 'loc_address'), hours = strings(f, 'loc_hours'), maps = strings(f, 'loc_map');
  return cleanLocations(
    Array.from({ length: Math.min(names.length, MAX_LOCATIONS * 2) }, (_, i) => ({ name: names[i], address: addr[i], hours: hours[i], mapUrl: maps[i] })),
  );
}
export const applyLocations = (content: unknown, l: Location[]) => ({ ...obj(content), locations: l });
export const readLocations = (content: unknown): Location[] => cleanLocations(obj(content).locations);
