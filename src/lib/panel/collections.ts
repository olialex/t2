// Reglas de colecciones (grupos manuales de productos; un producto puede estar en varias).
import { isUuid } from './products.ts';

export const MAX_COLLECTIONS = 40;
export const MAX_PER_PRODUCT = 12;
export const PICKER_LIMIT = 500;

export const COLLECTION_ERRORS: Record<string, string> = {
  nombre: 'Escribe el nombre de la colección (máximo 60 letras).',
  repetida: 'Ya tienes una colección con ese nombre.',
  limite: `Máximo ${MAX_COLLECTIONS} colecciones.`,
  migracion: 'Falta aplicar la migración de colecciones en este proyecto de Supabase.',
  guardar: 'No se pudo guardar. Inténtalo de nuevo.',
  invalido: 'La solicitud no es válida.',
};

export function cleanCollectionName(v: unknown): string | null {
  const name = String(v ?? '').replace(/\s+/g, ' ').trim();
  return name.length >= 1 && name.length <= 60 ? name : null;
}

export const uniqueUuids = (list: unknown[], max = 5000): string[] => [...new Set(list.map(String).filter(isUuid))].slice(0, max);

/**
 * La lista de la página puede estar recortada (solo se muestran N productos). Por eso solo se tocan los
 * productos que se MOSTRARON: lo demás se conserva tal cual.
 */
export function diffMembership(shown: string[], checked: string[], have: string[]): { add: string[]; remove: string[] } {
  const shownSet = new Set(shown);
  const checkedSet = new Set(checked.filter((id) => shownSet.has(id)));
  const haveSet = new Set(have);
  return {
    add: [...checkedSet].filter((id) => !haveSet.has(id)),
    remove: have.filter((id) => shownSet.has(id) && !checkedSet.has(id)),
  };
}

export const isMissingTable = (e: { code?: string; message?: string } | null | undefined): boolean =>
  !!e && (['42P01', 'PGRST205', 'PGRST200'].includes(e.code ?? '') || /schema cache|does not exist/i.test(e.message ?? ''));
