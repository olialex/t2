// Estilo que el superadmin elige para cada tienda (tenant_settings.theme).
// El color de marca se usa EXACTAMENTE como se eligió: nunca se cambia ni se corrige. Lo único que se calcula es el
// color del texto que va encima (blanco o negro, el que más se lea). Si el contraste es bajo, el panel solo AVISA.
import { contrastRatio } from '../contrast.ts';

export type Radius = 'soft' | 'square';
export type CardStyle = 'classic' | 'clean';
export const RATIOS = ['1:1', '4:5', '3:4'] as const;
export type Ratio = (typeof RATIOS)[number];
export const cleanRatio = (v: unknown): Ratio => ((RATIOS as readonly unknown[]).includes(v) ? (v as Ratio) : '1:1');
export interface StoreTheme { brand: string | null; onBrand: string | null; radius: Radius; card: CardStyle; ratio: Ratio }

const CANVAS = '#f7f6f3'; // --color-canvas: la marca también se usa como texto/enlace sobre este fondo
export const MIN_CONTRAST = 4.5;
const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

/** "#ABC" o "abc" o "#aabbcc" → "#aabbcc". Cualquier otra cosa → null. */
export function cleanHex(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  let s = v.trim().toLowerCase();
  if (!s.startsWith('#')) s = `#${s}`;
  if (!HEX.test(s)) return null;
  if (s.length === 4) s = '#' + [...s.slice(1)].map((c) => c + c).join('');
  return s;
}

export interface BrandResult { brand: string; onBrand: string }

/** Texto sobre la marca: blanco o tinta si llegan a 4,5:1; si no, negro puro o blanco (el que más contraste dé). */
function textOn(brand: string): string {
  for (const c of ['#ffffff', '#18181b']) if (contrastRatio(c, brand) >= MIN_CONTRAST) return c;
  return contrastRatio('#000000', brand) >= contrastRatio('#ffffff', brand) ? '#000000' : '#ffffff';
}

/** El color queda tal cual; solo se elige el texto (blanco o negro) que mejor se lee encima. */
export function resolveBrand(chosen: string): BrandResult {
  return { brand: chosen, onBrand: textOn(chosen) };
}

export interface ContrastNote { textOnBrand: number; brandOnCanvas: number; textOk: boolean; linkOk: boolean }

/** Solo informa (para mostrar un aviso en el panel). No cambia nada. */
export function brandContrast(brand: string): ContrastNote {
  const textOnBrand = contrastRatio(textOn(brand), brand);
  const brandOnCanvas = contrastRatio(brand, CANVAS);
  return { textOnBrand, brandOnCanvas, textOk: textOnBrand >= MIN_CONTRAST, linkOk: brandOnCanvas >= MIN_CONTRAST };
}

export function parseStoreTheme(raw: unknown): StoreTheme {
  const t = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const chosen = cleanHex(t.brand);
  const r = chosen ? resolveBrand(chosen) : null;
  return {
    brand: r?.brand ?? null,
    onBrand: r?.onBrand ?? null,
    radius: t.radius === 'square' ? 'square' : 'soft',
    card: t.card === 'clean' ? 'clean' : 'classic',
    ratio: cleanRatio(t.ratio),
  };
}

/** Valor para style="" del <html>. Solo contiene colores ya validados (#rrggbb): no hay forma de inyectar CSS. */
export const themeStyle = (t: StoreTheme): string | undefined =>
  t.brand && t.onBrand ? `--color-brand:${t.brand};--color-on-brand:${t.onBrand}` : undefined;
