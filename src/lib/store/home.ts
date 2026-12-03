// Secciones de la página de inicio: cuáles se ven y en qué orden (content.home). Si nunca se tocó, se ven todas.
export const HOME_SECTIONS = ['categories', 'featured', 'new', 'how'] as const;
export type HomeSection = (typeof HOME_SECTIONS)[number];
export const HOME_LABELS: Record<HomeSection, string> = {
  categories: 'Explora por categoría',
  featured: 'Destacados',
  new: 'Novedades',
  how: 'Cómo comprar',
};
export interface HomeConfig { order: HomeSection[]; hidden: HomeSection[] }

const known = (v: unknown): v is HomeSection => typeof v === 'string' && (HOME_SECTIONS as readonly string[]).includes(v);

/** Siempre devuelve las 4 secciones, sin repetir; las que falten van al final en su orden original. */
export function cleanHome(raw: unknown): HomeConfig {
  const c = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const given = (Array.isArray(c.order) ? c.order : []).filter(known);
  const order = [...new Set([...given, ...HOME_SECTIONS])] as HomeSection[];
  const hidden = [...new Set((Array.isArray(c.hidden) ? c.hidden : []).filter(known))] as HomeSection[];
  return { order, hidden };
}
