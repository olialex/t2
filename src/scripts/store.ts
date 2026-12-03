// Script global de la tienda: contador del carrito y botones "Agregar" de las tarjetas.
import { addItem, totals } from '../lib/cart/cart.ts';
import { loadCart, onCartChange, saveCart } from '../lib/cart/storage.ts';
import { showToast } from './toast.ts';
import './search-suggest.ts';
import './mini-cart.ts';
import './track.ts';
import './prefetch.ts';

const slug = document.body.dataset.tenant ?? '';
const cartHref = document.body.dataset.cartHref ?? '#';

function paintBadge(count: number): void {
  document.querySelectorAll<HTMLElement>('[data-cart-count]').forEach((el) => {
    el.textContent = String(count);
    el.hidden = count === 0;
  });
  document.querySelectorAll<HTMLElement>('[data-cart-link]').forEach((el) => {
    el.setAttribute('aria-label', count ? `Carrito, ${count} ${count === 1 ? 'producto' : 'productos'}` : 'Carrito');
  });
}

if (slug) {
  paintBadge(totals(loadCart(slug)).count);
  onCartChange(slug, (s) => paintBadge(totals(s).count));

  document.addEventListener('click', (e) => {
    const btn = (e.target as Element).closest<HTMLButtonElement>('[data-add]');
    if (!btn) return;
    const d = btn.dataset;
    const stock = d.stock === '' || d.stock === undefined ? null : Number(d.stock);
    const r = addItem(loadCart(slug), {
      id: d.id ?? '', slug: d.slug ?? '', name: d.name ?? 'Producto', price: Number(d.price), image: d.image || null, options: {}, stock,
    });
    if (r.full) return showToast('Tu carrito está lleno. Haz el pedido o quita algo para agregar más.');
    if (r.added === 0) return showToast('Ya tienes en tu carrito todas las unidades disponibles.', { href: cartHref, label: 'Ver carrito' });
    saveCart(slug, r.state);
    window.dispatchEvent(new CustomEvent('track:add', { detail: { id: d.id } }));
    const msg = r.capped ? `Agregado: ${d.name} (solo hay ${stock} disponibles)` : `Agregado: ${d.name}`;
    if (document.getElementById('mini-cart')) window.dispatchEvent(new CustomEvent('cart:added', { detail: { note: msg } }));
    else showToast(msg, { href: cartHref, label: 'Ver carrito' });
    const original = btn.textContent;
    btn.textContent = 'Agregado ✓';
    window.setTimeout(() => { btn.textContent = original; }, 1500);
  });
}
