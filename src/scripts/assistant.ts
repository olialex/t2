// Chat del asistente (cliente y dueño). Se carga SOLO cuando la persona lo abre. Todo se pinta con textContent
// (nunca innerHTML) y los enlaces solo se aceptan si son rutas del propio sitio.
interface ProductCard { id: string; name: string; href: string; price: string; regular?: string; image: string | null; available: boolean }
type Ui =
  | { type: 'products'; items: ProductCard[] }
  | { type: 'table'; title: string; columns: string[]; rows: string[][]; links?: string[] }
  | { type: 'link'; label: string; href: string };
interface Reply { reply?: string; ui?: Ui[]; conversationId?: string; error?: string; code?: string; privacy?: number; left?: number }

const store = (k: string, v?: string): string | null => {
  try {
    if (v === undefined) return sessionStorage.getItem(k);
    sessionStorage.setItem(k, v);
  } catch { /* sin almacenamiento: el chat funciona igual, solo olvida la conversación al recargar */ }
  return null;
};
const memory = new Map<string, string>();
const get = (k: string) => store(k) ?? memory.get(k) ?? null;
const put = (k: string, v: string) => { memory.set(k, v); store(k, v); };

// crypto.randomUUID solo existe en páginas seguras (https o localhost): con http por la red local de pruebas no está
const newId = (): string => {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
};

const safeHref = (h: string): string => (/^\/(?!\/)[\w\-./?=&%]*$/.test(h) ? h : '#');
const plain = (t: string): string => t.replace(/\*\*(.+?)\*\*/g, '$1').replace(/^\s*[*#]+\s?/gm, '').trim();
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

function renderUi(ui: Ui): HTMLElement {
  if (ui.type === 'products') {
    const ul = el('ul', 'assistant__cards');
    for (const p of ui.items) {
      const li = el('li');
      const a = el('a', 'acard'); a.href = safeHref(p.href);
      if (p.image) { const img = el('img', 'acard__img'); img.src = p.image; img.alt = ''; img.loading = 'lazy'; img.width = 64; img.height = 64; a.append(img); }
      const body = el('span', 'acard__body');
      body.append(el('span', 'acard__name', p.name));
      const price = el('span', 'acard__price', p.price);
      if (p.regular) { const s = el('s', 'acard__regular', p.regular); price.append(' ', s); }
      body.append(price);
      if (!p.available) body.append(el('span', 'acard__tag', 'Agotado'));
      a.append(body); li.append(a); ul.append(li);
    }
    return ul;
  }
  if (ui.type === 'table') {
    const wrap = el('div', 'assistant__table');
    const t = el('table'); t.append(el('caption', undefined, ui.title));
    const head = el('tr'); for (const c of ui.columns) { const th = el('th', undefined, c); th.scope = 'col'; head.append(th); }
    const thead = el('thead'); thead.append(head); t.append(thead);
    const tb = el('tbody');
    ui.rows.forEach((r, i) => {
      const tr = el('tr');
      r.forEach((cell, j) => {
        const td = el('td');
        const link = ui.links?.[i];
        if (j === 0 && link) { const a = el('a', undefined, cell); a.href = safeHref(link); td.append(a); } else td.textContent = cell;
        tr.append(td);
      });
      tb.append(tr);
    });
    t.append(tb); wrap.append(t);
    return wrap;
  }
  const a = el('a', 'btn btn--secondary', ui.label); a.href = safeHref(ui.href);
  return a;
}

export function mountAssistant(root: HTMLElement): void {
  if (root.dataset.mounted) return;
  root.dataset.mounted = '1';
  const log = root.querySelector<HTMLElement>('[data-log]')!;
  const form = root.querySelector<HTMLFormElement>('[data-form]')!;
  const input = root.querySelector<HTMLInputElement>('[data-input]')!;
  const send = root.querySelector<HTMLButtonElement>('[data-send]')!;
  const chips = root.querySelector<HTMLElement>('.assistant__chips');
  const endpoint = root.dataset.endpoint ?? '';
  const tenant = root.dataset.tenant ?? '';
  const isPanel = endpoint.includes('/panel/');
  const convKey = `assistant-conv:${tenant}:${isPanel ? 'm' : 'c'}`;
  let session = get('assistant-session');
  if (!session) { session = newId(); put('assistant-session', session); }
  let busy = false;

  const add = (cls: string, text: string): HTMLElement => { const p = el('p', `assistant__msg ${cls}`, text); log.append(p); log.scrollTop = log.scrollHeight; return p; };

  async function ask(message: string): Promise<void> {
    if (busy || !message.trim()) return;
    busy = true; send.disabled = true; log.setAttribute('aria-busy', 'true');
    chips?.setAttribute('hidden', '');
    add('assistant__msg--me', message);
    const wait = add('assistant__msg--wait', 'Pensando…');
    wait.setAttribute('role', 'status');
    try {
      const res = await fetch(endpoint, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ tenant, session, message, conversationId: get(convKey) ?? undefined, path: location.pathname }),
      });
      let data: Reply = {};
      try { data = (await res.json()) as Reply; } catch { /* respuesta no JSON */ }
      wait.remove();
      if (!res.ok || !data.reply) {
        add('assistant__msg--error', data.error ?? 'No pude responder ahora. Inténtalo de nuevo en un momento.');
      } else {
        if (data.conversationId) put(convKey, data.conversationId);
        add('assistant__msg--bot', plain(data.reply));
        for (const u of data.ui ?? []) { log.append(renderUi(u)); }
        if (data.privacy) add('assistant__msg--note', 'Ocultamos datos personales de tu mensaje antes de enviarlo.');
        log.scrollTop = log.scrollHeight;
      }
    } catch {
      wait.remove();
      add('assistant__msg--error', 'No hay conexión. Revisa tu internet e inténtalo de nuevo.');
    } finally {
      busy = false; send.disabled = false; log.removeAttribute('aria-busy'); input.focus();
    }
  }

  form.addEventListener('submit', (e) => { e.preventDefault(); const t = input.value; input.value = ''; void ask(t); });
  root.addEventListener('click', (e) => {
    const chip = (e.target as Element).closest<HTMLElement>('[data-chip]');
    if (chip) void ask(chip.dataset.chip ?? '');
  });
}
