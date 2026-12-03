// Reglas del panel de Productos (puro, sin base de datos).
import { cleanFields } from './attributes.ts';
import type { BuyerField } from '../catalog/types.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => UUID.test(String(v ?? ''));

/** "Camisa Azul ñandú" → "camisa-azul-nandu" */
export function slugify(text: string): string {
  const s = String(text ?? '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    .slice(0, 60).replace(/-+$/g, '');
  return s || 'producto';
}

export const randomSuffix = (): string => Math.random().toString(36).slice(2, 6);

/** Acepta "12,5" o "12.50". null si no es válido. */
export function parseMoney(value: unknown): number | null {
  const n = Number(String(value ?? '').trim().replace(',', '.'));
  if (!Number.isFinite(n) || n < 0 || n > 999_999_999) return null;
  return Math.round(n * 100) / 100;
}

export const PRODUCT_ERRORS: Record<string, string> = {
  nombre: 'Escribe el nombre del producto (máximo 120 letras).',
  descripcion: 'La descripción es demasiado larga (máximo 5.000 letras).',
  precio: 'El precio no es válido. Ejemplo: 12,50.',
  stock: 'Las existencias deben ser un número entero (0 o más), o dejarse vacías.',
  categoria: 'Esa categoría no existe en tu tienda.',
  caracteristicas: 'Las características no se pudieron leer. Revisa que cada una tenga nombre y opciones.',
  guardar: 'No se pudo guardar. Inténtalo de nuevo.',
  invalido: 'La solicitud no es válida.',
  pedidos: 'Este producto ya aparece en pedidos, así que no se puede borrar. Ocúltalo en la tienda en su lugar.',
  permiso: 'No tienes permiso para esto.',
};

export interface ProductValues {
  name: string;
  description: string;
  price_usd: number;
  stock: number | null;
  category_id: string | null;
  is_active: boolean;
  is_featured: boolean;
  attributes?: { fields: BuyerField[] };
}

type FormLike = { get(name: string): unknown };

/** Lee y valida el formulario de producto. */
export function parseProductForm(form: FormLike): { values: ProductValues } | { error: string } {
  const name = String(form.get('name') ?? '').replace(/\s+/g, ' ').trim();
  if (name.length < 1 || name.length > 120) return { error: 'nombre' };

  const description = String(form.get('description') ?? '').replace(/\r\n/g, '\n').trim();
  if (description.length > 5000) return { error: 'descripcion' };

  const price = parseMoney(form.get('price_usd'));
  if (price === null) return { error: 'precio' };

  // Existencias vacías = sin límite
  const stockRaw = String(form.get('stock') ?? '').trim();
  let stock: number | null = null;
  if (stockRaw !== '') {
    if (!/^\d{1,7}$/.test(stockRaw)) return { error: 'stock' };
    stock = Number(stockRaw);
  }

  const cat = String(form.get('category_id') ?? '');
  if (cat && !isUuid(cat)) return { error: 'categoria' };

  let attributes: { fields: BuyerField[] } | undefined;
  const rawAttrs = form.get('attributes_json');
  if (rawAttrs !== null && rawAttrs !== undefined) {
    try {
      attributes = { fields: cleanFields(JSON.parse(String(rawAttrs))) };
    } catch {
      return { error: 'caracteristicas' };
    }
  }

  return {
    values: {
      name, description, price_usd: price, stock, category_id: cat || null,
      is_active: form.get('is_active') === 'on',
      is_featured: form.get('is_featured') === 'on',
      ...(attributes ? { attributes } : {}),
    },
  };
}

// ───── Lista ─────
export const PRODUCT_PAGE_SIZE = 20;
export const LOW_STOCK = 5;
export type StockFilter = '' | 'activos' | 'ocultos' | 'agotados' | 'pocas';
export const STOCK_FILTERS: Array<{ id: StockFilter; label: string }> = [
  { id: '', label: 'Todos' }, { id: 'activos', label: 'Visibles' }, { id: 'ocultos', label: 'Ocultos' },
  { id: 'agotados', label: 'Agotados' }, { id: 'pocas', label: 'Pocas unidades' },
];

export interface ProductFilters { q: string; cat: string; estado: StockFilter; page: number }

export function parseProductFilters(p: URLSearchParams): ProductFilters {
  const est = p.get('estado') ?? '';
  const estado = (STOCK_FILTERS.some((f) => f.id === est) ? est : '') as StockFilter;
  const q = (p.get('q') ?? '').replace(/[^\p{L}\p{N} .#-]/gu, '').trim().slice(0, 40);
  const cat = /^[a-z0-9-]{1,80}$/.test(p.get('cat') ?? '') ? (p.get('cat') as string) : '';
  const page = Math.max(1, Math.min(500, Number.parseInt(p.get('page') ?? '1', 10) || 1));
  return { q, cat, estado, page };
}

export function productHref(base: string, over: Partial<ProductFilters>, cur: ProductFilters): string {
  const n = { ...cur, page: 1, ...over };
  const sp = new URLSearchParams();
  if (n.q) sp.set('q', n.q);
  if (n.cat) sp.set('cat', n.cat);
  if (n.estado) sp.set('estado', n.estado);
  if (n.page > 1) sp.set('page', String(n.page));
  const s = sp.toString();
  return s ? `${base}?${s}` : base;
}

// ───── Fotos ─────
export const MAX_IMAGES = 8;

/** Comprueba los "bytes mágicos" de un WebP (no basta con confiar en el nombre o el tipo). */
export function isWebp(bytes: Uint8Array | null | undefined): boolean {
  if (!bytes || bytes.length < 12) return false;
  const ascii = (a: number, b: number) => String.fromCharCode(...bytes.slice(a, b));
  return ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP';
}

/** Mueve una foto una posición arriba/abajo. Devuelve los ids en el nuevo orden. */
export function moveId(ids: string[], id: string, dir: 'up' | 'down'): string[] {
  const i = ids.indexOf(id);
  const j = dir === 'up' ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= ids.length) return ids;
  const out = [...ids];
  [out[i], out[j]] = [out[j]!, out[i]!];
  return out;
}

/** Pone una foto de primera (principal), conservando el orden de las demás. */
export const makePrimary = (ids: string[], id: string): string[] => (ids.includes(id) ? [id, ...ids.filter((x) => x !== id)] : ids);

export const cleanAlt = (v: unknown): string => String(v ?? '').replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 140);
