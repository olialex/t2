// Sugerencias del buscador (patrón "combobox" accesible): flechas para moverse, Enter para abrir, Escape para cerrar.
interface Item { name: string; price: string; href: string }

export {}; // módulo propio: así sus nombres no chocan con los de otros scripts

const slug = document.body.dataset.tenant ?? '';

function attach(input: HTMLInputElement): void {
  const list = document.createElement('ul');
  list.id = `${input.id}-sug`;
  list.className = 'suggest';
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', 'Sugerencias');
  list.hidden = true;
  input.insertAdjacentElement('afterend', list);
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-expanded', 'false');
  input.setAttribute('aria-controls', list.id);
  (input.parentElement as HTMLElement).classList.add('suggest-host');

  let timer = 0;
  let ctl: AbortController | null = null;
  let active = -1;

  const options = () => Array.from(list.querySelectorAll<HTMLElement>('[role="option"]'));
  const close = () => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); active = -1; };
  const setActive = (i: number) => {
    const opts = options();
    opts.forEach((o, n) => o.setAttribute('aria-selected', String(n === i)));
    active = i;
    if (i >= 0 && opts[i]) input.setAttribute('aria-activedescendant', opts[i]!.id); else input.removeAttribute('aria-activedescendant');
  };
  function show(items: Item[]): void {
    list.replaceChildren();
    items.forEach((it, i) => {
      const li = document.createElement('li');
      li.id = `${list.id}-${i}`;
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', 'false');
      const a = document.createElement('a');
      a.href = it.href; // viene del servidor (ruta interna); se asigna como propiedad, nunca como HTML
      const n = document.createElement('span'); n.textContent = it.name;
      const p = document.createElement('strong'); p.textContent = it.price;
      a.append(n, p); li.append(a); list.append(li);
    });
    list.hidden = items.length === 0;
    input.setAttribute('aria-expanded', String(items.length > 0));
    active = -1;
  }

  input.addEventListener('input', () => {
    window.clearTimeout(timer);
    const q = input.value.trim();
    if (q.length < 2) { ctl?.abort(); close(); return; }
    timer = window.setTimeout(async () => {
      ctl?.abort();
      ctl = new AbortController();
      try {
        const res = await fetch(`/t/${encodeURIComponent(slug)}/sugerencias?q=${encodeURIComponent(q)}`, { signal: ctl.signal, headers: { accept: 'application/json' } });
        if (!res.ok) return close();
        const items = (await res.json()) as Item[];
        if (input.value.trim() === q) show(Array.isArray(items) ? items.filter((x) => typeof x.href === 'string' && x.href.startsWith('/')) : []);
      } catch { /* cancelado o sin red: se ignora, el buscador normal sigue funcionando */ }
    }, 200);
  });
  input.addEventListener('keydown', (e) => {
    const opts = options();
    if (e.key === 'Escape' && !list.hidden) { e.stopPropagation(); close(); }
    else if (e.key === 'ArrowDown' && opts.length) { e.preventDefault(); list.hidden = false; setActive((active + 1) % opts.length); }
    else if (e.key === 'ArrowUp' && opts.length) { e.preventDefault(); setActive((active - 1 + opts.length) % opts.length); }
    else if (e.key === 'Enter' && active >= 0) { e.preventDefault(); opts[active]?.querySelector('a')?.click(); }
  });
  input.addEventListener('blur', () => window.setTimeout(close, 150)); // deja tiempo para tocar una sugerencia
}

if (slug) document.querySelectorAll<HTMLInputElement>('#header-q, #dialog-q').forEach(attach);
