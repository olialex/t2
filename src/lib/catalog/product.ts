import type { BuyerField, Product } from './types.ts';
import { toNumber } from '../money.ts';

// kind: text = dato fijo (solo se muestra); select/radio/input = el comprador elige o escribe.
const BUYER_KINDS = ['select', 'radio', 'input'];

/** URL pública de una imagen del bucket product-images. */
export function storageUrl(base: string | undefined, path: string | null | undefined): string | null {
  if (!path) return null;
  if (/^https:\/\//.test(path)) return path;
  if (!base) return null;
  return `${base.replace(/\/$/, '')}/storage/v1/object/public/product-images/${path}`;
}

/** Oferta vigente (price_usd ya trae el descuento; regular_price_usd es el normal). */
export function offerOf(p: Pick<Product, 'regular_price_usd' | 'offer_percent' | 'offer_ends_at'>): { regular: number; percent: number; endsAt: string | null } | null {
  const regular = toNumber(p.regular_price_usd);
  const percent = toNumber(p.offer_percent);
  if (regular <= 0 || percent < 1) return null;
  return { regular, percent, endsAt: p.offer_ends_at ?? null };
}

const fieldsOf = (attributes: Product['attributes']): BuyerField[] =>
  Array.isArray(attributes?.fields) ? attributes.fields : [];

export const buyerFields = (attributes: Product['attributes']): BuyerField[] =>
  fieldsOf(attributes).filter((f) => BUYER_KINDS.includes(f.kind) && f.name);
export const specFields = (attributes: Product['attributes']): BuyerField[] =>
  fieldsOf(attributes).filter((f) => f.kind === 'text' && f.name && f.value);

/** ¿El comprador debe elegir algo (talla, color…) antes de agregar? */
export const needsChoices = (attributes: Product['attributes']): boolean => buyerFields(attributes).length > 0;

export type StockState = 'out' | 'low' | 'ok';
/** stock null = sin control de inventario (siempre disponible). */
export function stockState(stock: number | null | undefined, lowAt = 5): StockState {
  if (stock === null || stock === undefined) return 'ok';
  if (stock <= 0) return 'out';
  return stock <= lowAt ? 'low' : 'ok';
}
