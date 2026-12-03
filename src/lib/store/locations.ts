// Ubicaciones / puntos de venta del negocio (content.locations). Se muestran en el pie de la tienda.
export interface Location { name: string; address: string; hours: string; mapUrl: string }
export const MAX_LOCATIONS = 10;

const clean = (v: unknown, max: number): string =>
  (typeof v === 'string' ? v : '').replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

function https(v: unknown): string {
  try {
    const u = new URL(String(v ?? '').trim());
    return u.protocol === 'https:' && u.href.length <= 500 ? u.href : '';
  } catch {
    return '';
  }
}

export function cleanLocations(raw: unknown): Location[] {
  return (Array.isArray(raw) ? raw : []).slice(0, MAX_LOCATIONS).flatMap((r) => {
    const o = r && typeof r === 'object' ? (r as Record<string, unknown>) : {};
    const loc = { name: clean(o.name, 60), address: clean(o.address, 160), hours: clean(o.hours, 120), mapUrl: https(o.mapUrl) };
    return loc.name || loc.address ? [loc] : [];
  });
}
