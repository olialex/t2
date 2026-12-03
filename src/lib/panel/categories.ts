// Reglas de categorías del panel (puro). La jerarquía es de 2 niveles: padre → subcategoría.
import { isUuid, slugify } from './products.ts';

export const MAX_CATEGORIES = 200;

export const CATEGORY_ERRORS: Record<string, string> = {
  nombre: 'Escribe el nombre de la categoría (máximo 80 letras).',
  padre: 'Esa categoría padre no es válida. Solo puede ser una categoría principal de tu tienda.',
  nivel: 'Solo se permiten 2 niveles: categoría y subcategoría.',
  hijas: 'Esta categoría tiene subcategorías. Muévelas o elimínalas primero.',
  limite: `Llegaste al máximo de ${MAX_CATEGORIES} categorías.`,
  guardar: 'No se pudo guardar. Inténtalo de nuevo.',
  invalido: 'La solicitud no es válida.',
};

type FormLike = { get(name: string): unknown };

export interface CategoryValues { name: string; parent_id: string | null; is_active?: boolean }

export function parseCategoryForm(form: FormLike): { values: CategoryValues } | { error: string } {
  const name = String(form.get('name') ?? '').replace(/\s+/g, ' ').trim();
  if (name.length < 1 || name.length > 80) return { error: 'nombre' };
  const parent = String(form.get('parent_id') ?? '');
  if (parent && !isUuid(parent)) return { error: 'padre' };
  return { values: { name, parent_id: parent || null } };
}

export const categorySlug = (name: string): string => slugify(name);

/** Mueve un id una posición dentro de su grupo de hermanas. */
export function moveWithin(ids: string[], id: string, dir: 'up' | 'down'): string[] {
  const i = ids.indexOf(id);
  const j = dir === 'up' ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= ids.length) return ids;
  const out = [...ids];
  [out[i], out[j]] = [out[j]!, out[i]!];
  return out;
}

/** Traduce errores de la base (trigger de jerarquía y claves) a nuestras claves de mensaje. */
export function categoryDbError(error: { code?: string; message?: string } | null | undefined): string {
  if (!error) return 'guardar';
  const m = error.message ?? '';
  if (error.code === '23514' && /2 niveles|subcategor/i.test(m)) return m.includes('ya tiene subcategor') ? 'hijas' : 'nivel';
  if (error.code === '23514' || error.code === '23503') return 'padre';
  return 'guardar';
}
