// Contraste WCAG. Se usa en tests de tokens y, después, en Apariencia
// para corregir automáticamente el color de marca que elija el dueño.

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

export function parseHex(hex: string): [number, number, number] {
  if (!HEX.test(hex)) throw new Error(`Color inválido: ${hex}`);
  let h = hex.slice(1);
  if (h.length === 3) h = [...h].map((c) => c + c).join('');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
}

export function toHex([r, g, b]: [number, number, number]): string {
  return '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
}

export function luminance(hex: string): number {
  const [r, g, b] = parseHex(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  const [hi, lo] = la >= lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

const INK = '#18181b';
const WHITE = '#ffffff';

/** Texto (blanco o tinta) con mejor contraste sobre un fondo. */
export function readableOn(bg: string): string {
  return contrastRatio(WHITE, bg) >= contrastRatio(INK, bg) ? WHITE : INK;
}

/**
 * Si `fg` no llega a `min` contra `bg`, lo acerca a negro o blanco (el que más contraste dé)
 * en pasos pequeños hasta cumplir. Devuelve el color original si ya cumple.
 */
export function ensureContrast(fg: string, bg: string, min = 4.5): string {
  if (contrastRatio(fg, bg) >= min) return fg;
  const target = contrastRatio('#000000', bg) >= contrastRatio('#ffffff', bg) ? [0, 0, 0] : [255, 255, 255];
  const base = parseHex(fg);
  for (let t = 0.05; t <= 1.0001; t += 0.05) {
    const mixed = base.map((v, i) => v + (target[i]! - v) * t) as [number, number, number];
    const hex = toHex(mixed);
    if (contrastRatio(hex, bg) >= min) return hex;
  }
  return toHex(target as [number, number, number]);
}
