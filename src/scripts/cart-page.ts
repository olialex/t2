// Página del carrito: lista editable, totales y formulario de pedido.
import { applyFresh, keyOf, optionsText, removeItem, setQty, totals, type CartItem, type CartState } from '../lib/cart/cart.ts';
import { loadCart, onCartChange, saveCart } from '../lib/cart/storage.ts';
import { formatBs, formatUsd } from '../lib/money.ts';
import { normalizePhone, PHONE_ERRORS } from '../lib/phone.ts';

const root = document.querySelector<HTMLElement>('[data-cart-page]');
if (root) init(root);

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, string> = {}, ...kids: Array<Node | string>): HTMLElementTagNameMap[K] {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) n.setAttribute(k, v);
  n.append(...kids);
  return n;
}

function init(root: HTMLElement): void {
  const slug = root.dataset.tenant ?? '';
  const rate = root.dataset.rate ? Number(root.dataset.rate) : null;
  const showBs = root.dataset.showBs === '1' && rate !== null && Number.isFinite(rate);
  const productBase = root.dataset.productBase ?? '';
  const orderBase = root.dataset.orderBase ?? '';
  const $ = <T extends HTMLElement>(sel: string) => root.querySelector<T>(sel)!;

  const loading = $('[data-cart-loading]');
  const empty = $('[data-cart-empty]');
  const content = $('[data-cart-content]');
  const list = $('[data-cart-list]');
  const notice = $('[data-cart-notice]');
  const heading = $('[data-cart-heading]');
  const form = $<HTMLFormElement>('[data-checkout-form]');
  const submit = $<HTMLButtonElement>('[data-submit]');
  const formError = $('[data-form-error]');

  let state: CartState = loadCart(slug);
  let requestId = crypto.randomUUID();

  function money(usd: number): string {
    return showBs ? `${formatUsd(usd)} · ≈ ${formatBs(usd * (rate as number))}` : formatUsd(usd);
  }

  function line(i: CartItem): HTMLLIElement {
    const key = keyOf(i);
    const opts = optionsText(i.options);
    const media = i.image
      ? el('img', { src: i.image, alt: '', width: '72', height: '72', loading: 'lazy' })
      : el('span', { class: 'cart-line__ph', 'aria-hidden': 'true' });
    const name = i.slug ? el('a', { href: `${productBase}${i.slug}` }, i.name) : el('span', {}, i.name);
    const dec = el('button', { type: 'button', class: 'btn btn--secondary btn--icon', 'data-dec': key, 'aria-label': `Quitar una unidad de ${i.name}` }, '−');
    const inc = el('button', { type: 'button', class: 'btn btn--secondary btn--icon', 'data-inc': key, 'aria-label': `Agregar una unidad de ${i.name}` }, '+');
    if (i.stock !== null && i.qty >= i.stock) { inc.setAttribute('aria-disabled', 'true'); inc.title = 'No hay más unidades disponibles'; }
    const remove = el('button', { type: 'button', class: 'btn btn--ghost', 'data-remove': key, 'aria-label': `Quitar ${i.name} del carrito` }, 'Quitar');
    return el('li', { class: 'cart-line' },
      el('div', { class: 'cart-line__media' }, media),
      el('div', { class: 'cart-line__body' },
        el('p', { class: 'cart-line__name' }, name),
        opts ? el('p', { class: 'cart-line__opts' }, opts) : '',
        el('p', { class: 'cart-line__unit' }, `${formatUsd(i.price)} c/u`),
        el('div', { class: 'cart-line__actions' },
          el('div', { class: 'qty', role: 'group', 'aria-label': `Cantidad de ${i.name}` }, dec, el('span', { class: 'qty__value' }, String(i.qty)), inc),
          remove),
      ),
      el('p', { class: 'cart-line__total' }, formatUsd(i.price * i.qty)),
    );
  }

  function render(focus?: string): void {
    loading.hidden = true;
    const empty_ = state.items.length === 0;
    empty.hidden = !empty_;
    content.hidden = empty_;
    if (empty_) { if (focus) heading.focus(); return; }
    list.replaceChildren(...state.items.map(line));
    const t = totals(state);
    $('[data-count]').textContent = `${t.count} ${t.count === 1 ? 'producto' : 'productos'}`;
    $('[data-subtotal]').textContent = money(t.subtotal);
    if (focus) {
      const target = list.querySelector<HTMLElement>(`[${focus}]`) ?? list.querySelector<HTMLElement>('[data-remove]') ?? heading;
      target.focus();
    }
  }

  function commit(next: CartState, focus?: string): void {
    state = next;
    saveCart(slug, state);
    render(focus);
  }

  list.addEventListener('click', (e) => {
    const t = (e.target as Element).closest<HTMLElement>('[data-dec],[data-inc],[data-remove]');
    if (!t) return;
    if (t.dataset.remove !== undefined) {
      const idx = state.items.findIndex((i) => keyOf(i) === t.dataset.remove);
      const name = state.items[idx]?.name ?? '';
      commit(removeItem(state, t.dataset.remove), state.items.length > 1 ? `data-remove` : 'x');
      notice.textContent = `Quitaste ${name} del carrito.`;
      return;
    }
    const key = (t.dataset.dec ?? t.dataset.inc) as string;
    const item = state.items.find((i) => keyOf(i) === key);
    if (!item) return;
    const next = item.qty + (t.dataset.inc !== undefined ? 1 : -1);
    commit(setQty(state, key, next), `${t.dataset.inc !== undefined ? 'data-inc' : 'data-dec'}="${key.replace(/"/g, '\\"')}"`);
  });

  // Precios y stock vigentes (lo guardado puede estar viejo)
  async function refresh(): Promise<void> {
    if (!state.items.length) return;
    try {
      const ids = [...new Set(state.items.map((i) => i.id))].join(',');
      const res = await fetch(`/api/cart-items?tenant=${encodeURIComponent(slug)}&ids=${ids}`);
      if (!res.ok) return;
      const data = (await res.json()) as { items?: Parameters<typeof applyFresh>[1] };
      const r = applyFresh(state, data.items ?? []);
      const parts: string[] = [];
      if (r.removed.length) parts.push(`Quitamos de tu carrito lo que ya no está disponible: ${r.removed.join(', ')}.`);
      if (r.changed.length) parts.push(`Actualizamos precio o cantidad de: ${r.changed.join(', ')}.`);
      if (parts.length) { notice.textContent = parts.join(' '); commit(r.state); }
    } catch { /* sin red: se sigue con lo guardado; el servidor valida de todos modos */ }
  }

  // ── Formulario de pedido ──
  const field = (name: string) => form.elements.namedItem(name) as HTMLInputElement | HTMLTextAreaElement;
  function setError(name: string, message: string): void {
    const input = field(name);
    const msg = form.querySelector<HTMLElement>(`[data-error-for="${name}"]`)!;
    msg.textContent = message;
    msg.hidden = !message;
    if (message) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
  }
  function showFormError(message: string): void {
    formError.textContent = message;
    formError.hidden = !message;
    if (message) formError.focus();
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    showFormError('');
    const name = field('name').value.trim();
    const phone = normalizePhone(field('phone').value);
    setError('name', name ? '' : 'Escribe tu nombre.');
    setError('phone', phone.ok ? '' : PHONE_ERRORS[phone.reason]);
    if (!name || !phone.ok) { form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(); return; }

    submit.setAttribute('aria-disabled', 'true');
    submit.textContent = 'Enviando…';
    form.setAttribute('aria-busy', 'true');
    try {
      const res = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          tenant: slug,
          items: state.items.map((i) => ({ product_id: i.id, quantity: i.qty, options: i.options })),
          name, phone: phone.digits,
          notes: field('notes').value,
          payMethod: (form.querySelector<HTMLInputElement>('input[name="payMethod"]:checked'))?.value ?? '',
          website: field('website').value,
          clientRequestId: requestId,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as Record<string, any>;
      if (!res.ok || !data.ok) {
        if (res.status >= 400 && res.status < 500 && res.status !== 429) requestId = crypto.randomUUID(); // datos cambiaron: pedido nuevo
        showFormError(String(data.error ?? 'No se pudo crear el pedido. Intenta de nuevo.'));
        return;
      }
      try { sessionStorage.setItem(`order:${data.code}`, JSON.stringify({ ...data, name })); } catch { /* sin sessionStorage */ }
      saveCart(slug, { v: 1, items: [] });
      window.location.assign(`${orderBase}${encodeURIComponent(String(data.code))}`);
    } catch {
      showFormError('No pudimos conectar. Revisa tu internet e intenta de nuevo; tu carrito sigue guardado.');
    } finally {
      submit.removeAttribute('aria-disabled');
      submit.textContent = 'Enviar pedido';
      form.removeAttribute('aria-busy');
    }
  });

  submit.addEventListener('click', (e) => { if (submit.getAttribute('aria-disabled') === 'true') e.preventDefault(); });
  onCartChange(slug, (s) => { state = s; render(); });
  render();
  void refresh();
}
