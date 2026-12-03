// Estadísticas propias, sin cookies: qué se acepta del navegador antes de llegar a la base de datos.
export const KINDS = ['visit', 'view', 'add', 'search', 'search_empty'] as const;
export type Kind = (typeof KINDS)[number];
export interface TrackEvent {
  kind: Kind;
  productId: string | null;
  query: string | null;
  device: 'mobile' | 'tablet' | 'desktop';
  referrer: string | null;
  session: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SESSION = /^[a-z0-9]{8,32}$/;
const HOST = /^[a-z0-9.-]{1,80}$/i;

export function parseTrack(raw: unknown): TrackEvent | null {
  if (!raw || typeof raw !== 'object') return null;
  const b = raw as Record<string, unknown>;
  if (typeof b.kind !== 'string' || !(KINDS as readonly string[]).includes(b.kind)) return null;
  const kind = b.kind as Kind;
  if (typeof b.session !== 'string' || !SESSION.test(b.session)) return null;
  const device = b.device === 'mobile' || b.device === 'tablet' ? b.device : 'desktop';
  let productId: string | null = null;
  if (kind === 'view' || kind === 'add') {
    if (typeof b.productId !== 'string' || !UUID.test(b.productId)) return null;
    productId = b.productId.toLowerCase();
  }
  let query: string | null = null;
  if (kind === 'search' || kind === 'search_empty') {
    query = (typeof b.query === 'string' ? b.query : '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || null;
    if (!query) return null;
  }
  const referrer = typeof b.referrer === 'string' && HOST.test(b.referrer) ? b.referrer.toLowerCase() : null;
  return { kind, productId, query, device, referrer, session: b.session };
}

/** Solo el nombre del sitio de origen (nunca la dirección completa). Vacío si viene de la misma tienda. */
export function referrerHost(referrer: string, ownHost: string): string | null {
  try {
    const h = new URL(referrer).hostname.replace(/^www\./, '');
    return h && h !== ownHost.replace(/^www\./, '') ? h.slice(0, 80) : null;
  } catch {
    return null;
  }
}

export const deviceFor = (width: number): 'mobile' | 'tablet' | 'desktop' => (width < 768 ? 'mobile' : width < 1024 ? 'tablet' : 'desktop');
