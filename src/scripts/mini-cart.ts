// Carrito lateral: se abre al agregar un producto y permite cambiar cantidades o quitar sin salir de la página.
import { keyOf, optionsText, removeItem, setQty, totals, type CartItem } from '../lib/cart/cart.ts';
import { loadCart, saveCart } from '../lib/cart/storage.ts';
import { formatUsd } from '../lib/money.ts';

const slug = document.body.dataset.tenant ?? '';
const dlg = document.getElementById('mini-cart');

if (slug && dlg instanceof HTMLDialogElement) {
  const list = dlg.querySelector<HTMLUListElement>('[data-mini-list]')!;
  const empty = dlg.querySelector<HTMLElement>('[data-mini-empty]')!;
  const total = dlg.querySelector<HTMLElement>('[data-mini-total]')!;
  const sub = dlg.querySelector<HTMLElement>('[data-mini-subtotal]')!;
  const note = dlg.querySelector<HTMLElement>('[data-mini-note]')!;
  const checkout = dlg.querySelector<HTMLElement>('[data-mini-checkout]')!;

  const btn = (label: string, aria: string, act: string, key: string) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'btn btn--secondary btn--icon'; b.textContent = label;
    b.setAttribute('aria-label', aria); b.dataset.act = act; b.dataset.key = key;
    return b;
  };

  function row(it: CartItem): HTMLLIElement {
    const key = keyOf(it);
    const li = document.createElement('li');
    li.className = 'mini__item';
    const info = document.createElement('div');
    const name = document.createElement('p'); name.className = 'mini__name'; name.textContent = it.name;
    info.append(name);
    const opts = optionsText(it.options);
    if (opts) { const o = document.createElement('p'); o.className = 'mini__opts'; o.textContent = opts; info.append(o); }
    const price = document.createElement('p'); price.className = 'mini__price'; price.textContent = `${formatUsd(it.price * it.qty)}`; info.append(price);
    const qty = document.createElement('div'); qty.className = 'mini__qty';
    const n = document.createElement('span'); n.textContent = String(it.qty); n.setAttribute('aria-label', `Cantidad: ${it.qty}`);
    qty.append(btn('−', `Quitar una unidad de ${it.name}`, 'dec', key), n, btn('+', `Agregar una unidad de ${it.name}`, 'inc', key));
    const rm = document.createElement('button');
    rm.type = 'button'; rm.className = 'btn btn--ghost'; rm.textContent = 'Quitar'; rm.dataset.act = 'rm'; rm.dataset.key = key;
    rm.setAttribute('aria-label', `Quitar ${it.name} del carrito`);
    li.append(info, qty, rm);
    return li;
  }

  function render(): void {
    const s = loadCart(slug);
    list.replaceChildren(...s.items.map(row));
    const t = totals(s);
    empty.hidden = s.items.length > 0;
    total.hidden = s.items.length === 0;
    sub.textContent = formatUsd(t.subtotal);
    checkout.hidden = s.items.length === 0;
  }

  dlg.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('[data-act]');
    if (!b) return;
    const s = loadCart(slug);
    const it = s.items.find((x) => keyOf(x) === b.dataset.key);
    if (!it) return;
    const max = it.stock === null ? 99 : Math.max(0, Math.min(99, it.stock));
    const next = b.dataset.act === 'rm' ? removeItem(s, b.dataset.key!)
      : setQty(s, b.dataset.key!, Math.min(max, Math.max(0, it.qty + (b.dataset.act === 'inc' ? 1 : -1))));
    note.hidden = true;
    saveCart(slug, next);
    render();
    // Devuelve el foco al mismo botón (o a "Seguir comprando" si la fila desapareció)
    const again = Array.from(dlg.querySelectorAll<HTMLElement>('[data-act]')).find((x) => x.dataset.key === b.dataset.key && x.dataset.act === b.dataset.act);
    (again ?? dlg.querySelector<HTMLElement>('[data-dialog-close].btn--secondary'))?.focus();
  });

  window.addEventListener('cart:added', (e) => {
    const msg = (e as CustomEvent<{ note?: string }>).detail?.note ?? '';
    note.textContent = msg; note.hidden = !msg;
    render();
    if (!dlg.open) dlg.showModal();
  });
}
