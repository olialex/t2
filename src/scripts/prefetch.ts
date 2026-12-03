// Precarga la página a la que el visitante está a punto de ir: al pasar el puntero (80 ms) o al tocar.
// Así, cuando hace clic, el HTML ya está en el navegador. Solo páginas públicas de la tienda.
const done = new Set<string>();
const MAX = 24;
const SKIP = /^\/(panel|api|login|auth)(\/|$)/;

const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
const saveData = conn?.saveData === true;

function target(el: EventTarget | null): string | null {
  const a = (el as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
  if (!a || a.target === '_blank' || a.hasAttribute('download') || a.hasAttribute('data-no-prefetch')) return null;
  const u = new URL(a.href, location.href);
  if (u.origin !== location.origin || SKIP.test(u.pathname)) return null;
  if (u.pathname === location.pathname && u.search === location.search) return null;
  return u.pathname + u.search;
}

function prefetch(url: string): void {
  if (saveData || done.has(url) || done.size >= MAX) return;
  done.add(url);
  const link = document.createElement('link');
  if (link.relList?.supports?.('prefetch')) {
    link.rel = 'prefetch';
    link.href = url;
    link.as = 'document';
    document.head.append(link);
  } else {
    fetch(url, { credentials: 'same-origin', priority: 'low' } as RequestInit).catch(() => {});
  }
}

let timer: number | undefined;
document.addEventListener('pointerover', (e) => {
  if ((e as PointerEvent).pointerType === 'touch') return;
  const url = target(e.target);
  clearTimeout(timer);
  if (url) timer = window.setTimeout(() => prefetch(url), 80);
}, { passive: true });
document.addEventListener('pointerout', () => clearTimeout(timer), { passive: true });
document.addEventListener('touchstart', (e) => { const url = target(e.target); if (url) prefetch(url); }, { passive: true });
document.addEventListener('focusin', (e) => { const url = target(e.target); if (url) prefetch(url); });
