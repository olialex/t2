// Lógica pura del carrito (sin navegador): se puede probar en Node.
// Guarda lo mínimo; precios y stock se refrescan con /api/cart-items y el total real lo calcula el servidor.

export type Options = Record<string, string>;

export interface CartItem {
  id: string; // product_id (uuid)
  slug: string;
  name: string;
  price: number; // USD, al momento de agregar (se refresca)
  image: string | null;
  qty: number;
  options: Options;
  stock: number | null; // null = sin control de inventario
}
export interface CartState { v: 1; items: CartItem[] }

export const MAX_QTY = 99;
export const MAX_ITEMS = 50;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const emptyCart = (): CartState => ({ v: 1, items: [] });

const cleanText = (v: unknown, max: number): string =>
  String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

export function cleanOptions(raw: unknown): Options {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Options = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>).slice(0, 10)) {
    const key = cleanText(k, 40);
    const val = cleanText(v, 60);
    if (key && val) out[key] = val;
  }
  return out;
}

/** Misma combinación producto + opciones = misma línea del carrito. */
export function itemKey(id: string, options: Options): string {
  const opts = Object.entries(options).sort(([a], [b]) => a.localeCompare(b));
  return opts.length ? `${id}|${opts.map(([k, v]) => `${k}=${v}`).join('&')}` : id;
}
export const keyOf = (i: Pick<CartItem, 'id' | 'options'>): string => itemKey(i.id, i.options);

const capQty = (qty: number, stock: number | null): number => {
  const max = stock === null ? MAX_QTY : Math.min(MAX_QTY, Math.max(0, stock));
  return Math.max(0, Math.min(max, Math.floor(qty)));
};

/** Lo guardado en localStorage (puede estar roto, ser de otra versión o manipulado) → carrito seguro. */
export function parseCart(raw: string | null | undefined): CartState {
  if (!raw) return emptyCart();
  let data: unknown;
  try { data = JSON.parse(raw); } catch { return emptyCart(); }
  const list = data && typeof data === 'object' && Array.isArray((data as { items?: unknown }).items) ? (data as { items: unknown[] }).items : [];
  const items: CartItem[] = [];
  const seen = new Set<string>();
  for (const r of list.slice(0, MAX_ITEMS)) {
    if (!r || typeof r !== 'object') continue;
    const o = r as Record<string, unknown>;
    if (!UUID.test(String(o.id))) continue;
    const stock = o.stock === null || o.stock === undefined ? null : Number.isFinite(Number(o.stock)) ? Math.max(0, Math.floor(Number(o.stock))) : null;
    const qty = capQty(Number(o.qty), stock);
    const price = Number(o.price);
    if (qty < 1 || !Number.isFinite(price) || price < 0) continue;
    const item: CartItem = {
      id: String(o.id).toLowerCase(),
      slug: /^[a-z0-9-]{1,120}$/.test(String(o.slug)) ? String(o.slug) : '',
      name: cleanText(o.name, 120) || 'Producto',
      price,
      image: typeof o.image === 'string' && /^https:\/\//.test(o.image) ? o.image : null,
      qty,
      options: cleanOptions(o.options),
      stock,
    };
    const key = keyOf(item);
    if (seen.has(key)) continue;
    seen.add(key);
    items.push(item);
  }
  return { v: 1, items };
}

export interface AddResult { state: CartState; added: number; capped: boolean; full: boolean }

/** Agrega `qty` unidades. Respeta el stock y los máximos; informa si tuvo que recortar. */
export function addItem(state: CartState, item: Omit<CartItem, 'qty'>, qty = 1): AddResult {
  const key = keyOf(item);
  const items = state.items.map((i) => ({ ...i }));
  const existing = items.find((i) => keyOf(i) === key);
  if (!existing && items.length >= MAX_ITEMS) return { state, added: 0, capped: false, full: true };
  const before = existing?.qty ?? 0;
  const want = before + Math.max(1, Math.floor(qty));
  const next = capQty(want, item.stock);
  if (next < 1) return { state, added: 0, capped: true, full: false };
  if (existing) { existing.qty = next; existing.price = item.price; existing.stock = item.stock; }
  else items.push({ ...item, qty: next, options: cleanOptions(item.options) });
  return { state: { v: 1, items }, added: next - before, capped: next < want, full: false };
}

export function setQty(state: CartState, key: string, qty: number): CartState {
  const items = state.items
    .map((i) => (keyOf(i) === key ? { ...i, qty: capQty(qty, i.stock) } : i))
    .filter((i) => i.qty > 0);
  return { v: 1, items };
}

export const removeItem = (state: CartState, key: string): CartState => ({ v: 1, items: state.items.filter((i) => keyOf(i) !== key) });

export function totals(state: CartState): { count: number; subtotal: number } {
  let count = 0;
  let cents = 0;
  for (const i of state.items) { count += i.qty; cents += Math.round(i.price * 100) * i.qty; }
  return { count, subtotal: cents / 100 };
}

export interface FreshProduct { id: string; slug: string; name: string; priceUsd: number; stock: number | null; image: string | null }
export interface FreshResult { state: CartState; removed: string[]; changed: string[] }

/**
 * Aplica precios/stock vigentes. Quita lo que ya no existe o está agotado, recorta cantidades
 * y avisa qué cambió (por nombre) para mostrarlo al comprador.
 */
export function applyFresh(state: CartState, fresh: FreshProduct[]): FreshResult {
  const byId = new Map(fresh.map((f) => [f.id.toLowerCase(), f]));
  const removed: string[] = [];
  const changed: string[] = [];
  const items: CartItem[] = [];
  for (const i of state.items) {
    const f = byId.get(i.id);
    if (!f || (f.stock !== null && f.stock <= 0)) { removed.push(i.name); continue; }
    const qty = capQty(i.qty, f.stock);
    if (f.priceUsd !== i.price || qty !== i.qty) changed.push(f.name);
    items.push({ ...i, slug: f.slug || i.slug, name: f.name, price: f.priceUsd, image: f.image ?? i.image, stock: f.stock, qty });
  }
  return { state: { v: 1, items }, removed, changed };
}

/** {Talla: "M", Color: "Rojo"} → "Talla: M, Color: Rojo" */
export const optionsText = (o: Options): string => Object.entries(o).map(([k, v]) => `${k}: ${v}`).join(', ');
