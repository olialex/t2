// Catálogo en vivo: al marcar un filtro u ordenar, los resultados se actualizan SIN recargar la página.
// Si algo falla (o no hay JavaScript) todo sigue funcionando con los botones "Aplicar" / "Ordenar".
let ctl: AbortController | null = null;
let timer = 0;
let status: HTMLElement | null = null;

function announce(text: string): void {
  if (!status) {
    status = document.createElement('p');
    status.className = 'visually-hidden';
    status.setAttribute('role', 'status');
    document.body.append(status);
  }
  status.textContent = text;
}

/** Los datos del formulario como dirección: sin campos vacíos y siempre desde la página 1. */
export function urlFromForm(form: HTMLFormElement): URL {
  const url = new URL(form.getAttribute('action') || location.pathname, location.origin);
  const fd = new FormData(form);
  for (const [k, v] of fd) if (typeof v === 'string' && v.trim() !== '' && k !== 'page') url.searchParams.append(k, v);
  // Los campos ocultos "sort" y "q" del formulario de filtros pueden estar viejos (se cambiaron en vivo): se toman de la dirección actual
  if (form.classList.contains('filters')) {
    const now = new URL(location.href).searchParams;
    for (const k of ['sort', 'q']) { url.searchParams.delete(k); const v = now.get(k); if (v) url.searchParams.set(k, v); }
  }
  return url;
}

async function update(url: URL): Promise<void> {
  ctl?.abort();
  ctl = new AbortController();
  const results = document.querySelector<HTMLElement>('.catalog__results');
  if (!results) return;
  results.setAttribute('aria-busy', 'true');
  try {
    const res = await fetch(url, { signal: ctl.signal, headers: { accept: 'text/html' } });
    if (!res.ok) throw new Error(String(res.status));
    const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
    const fresh = doc.querySelector<HTMLElement>('.catalog__results');
    if (!fresh) throw new Error('sin resultados');
    results.replaceChildren(...Array.from(fresh.childNodes).map((n) => document.importNode(n, true)));
    history.replaceState(null, '', url);
    announce(results.querySelector('.toolbar__count')?.textContent?.trim() ?? 'Resultados actualizados');
  } catch (e) {
    if ((e as Error).name !== 'AbortError') announce('No se pudieron actualizar los resultados. Usa el botón Aplicar.');
  } finally {
    results.removeAttribute('aria-busy');
  }
}

document.addEventListener('change', (e) => {
  const el = e.target as HTMLElement;
  const form = el.closest<HTMLFormElement>('form.filters, form.toolbar__sort');
  if (!form) return;
  window.clearTimeout(timer);
  timer = window.setTimeout(() => void update(urlFromForm(form)), 250);
});
