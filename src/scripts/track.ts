// Estadísticas sin cookies: un código al azar por pestaña (sessionStorage). Respeta "No rastrear" y el control global de privacidad.
import { deviceFor, referrerHost } from '../lib/analytics/track.ts';

const slug = document.body.dataset.tenant ?? '';
const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
const optedOut = nav.doNotTrack === '1' || nav.globalPrivacyControl === true;

function sid(): string {
  try {
    let v = sessionStorage.getItem('sid');
    if (!v) {
      const a = new Uint8Array(10);
      crypto.getRandomValues(a);
      v = Array.from(a, (n) => (n % 36).toString(36)).join('');
      sessionStorage.setItem('sid', v);
    }
    return v;
  } catch {
    return ''; // sin almacenamiento: no se registra nada
  }
}

function send(kind: string, extra: Record<string, unknown> = {}): void {
  const session = sid();
  if (!slug || !session || optedOut) return;
  const body = JSON.stringify({ tenant: slug, kind, session, device: deviceFor(window.innerWidth), ...extra });
  try {
    if (!(navigator.sendBeacon && navigator.sendBeacon('/api/track', new Blob([body], { type: 'text/plain' })))) {
      void fetch('/api/track', { method: 'POST', body, keepalive: true, headers: { 'content-type': 'text/plain' } });
    }
  } catch { /* nunca molesta */ }
}

if (slug && !optedOut) {
  // Visita: una por pestaña cada 30 minutos
  try {
    const last = Number(sessionStorage.getItem('visit_at') ?? 0);
    if (Date.now() - last > 30 * 60_000) {
      sessionStorage.setItem('visit_at', String(Date.now()));
      send('visit', { referrer: document.referrer ? referrerHost(document.referrer, location.hostname) : null });
    }
  } catch { /* sin almacenamiento */ }

  const product = document.querySelector<HTMLElement>('[data-product]');
  if (product?.dataset.id) send('view', { productId: product.dataset.id });

  const search = document.querySelector<HTMLElement>('[data-search-q]');
  if (search?.dataset.searchQ) send(search.dataset.searchCount === '0' ? 'search_empty' : 'search', { query: search.dataset.searchQ });

  window.addEventListener('track:add', (e) => {
    const id = (e as CustomEvent<{ id?: string }>).detail?.id;
    if (id) send('add', { productId: id });
  });
}
