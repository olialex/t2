// Página de producto: galería, cantidad y "Agregar al carrito".
import { addItem } from '../lib/cart/cart.ts';
import { loadCart, saveCart } from '../lib/cart/storage.ts';
import { showToast } from './toast.ts';

const root = document.querySelector<HTMLElement>('[data-product]');
if (root) {
  const slug = document.body.dataset.tenant ?? '';
  const cartHref = document.body.dataset.cartHref ?? '#';
  const d = root.dataset;
  const stock = d.stock === '' || d.stock === undefined ? null : Number(d.stock);

  // Galería: las miniaturas son enlaces a la imagen grande; con JS cambian la principal sin recargar
  const main = root.querySelector<HTMLImageElement>('[data-main-image]');
  root.querySelectorAll<HTMLAnchorElement>('[data-thumb]').forEach((a) => {
    a.addEventListener('click', (e) => {
      if (!main) return;
      e.preventDefault();
      main.src = a.dataset.full ?? a.href;
      main.alt = a.dataset.alt ?? '';
      root.querySelectorAll('[data-thumb]').forEach((t) => t.removeAttribute('aria-current'));
      a.setAttribute('aria-current', 'true');
    });
  });

  // Ampliar: abre la foto en un diálogo; con varias fotos se navega con los botones o las flechas del teclado
  const zoomLink = root.querySelector<HTMLAnchorElement>('[data-zoom]');
  const zoom = document.getElementById('zoom-dialog');
  if (zoomLink && zoom instanceof HTMLDialogElement && main) {
    const thumbs = Array.from(root.querySelectorAll<HTMLAnchorElement>('[data-thumb]'));
    const photos = thumbs.length ? thumbs.map((a) => ({ src: a.dataset.full ?? a.href, alt: a.dataset.alt ?? '' })) : [{ src: main.src, alt: main.alt }];
    const img = zoom.querySelector<HTMLImageElement>('[data-zoom-img]')!;
    const count = zoom.querySelector<HTMLElement>('[data-zoom-count]');
    let at = 0;
    const show = (i: number) => {
      at = (i + photos.length) % photos.length;
      const ph = photos[at]!;
      img.src = ph.src; img.alt = ph.alt || (d.name ?? '');
      if (count) count.textContent = `${at + 1} de ${photos.length}`;
    };
    zoomLink.addEventListener('click', (e) => {
      e.preventDefault();
      const current = thumbs.findIndex((a) => a.getAttribute('aria-current') === 'true');
      show(Math.max(0, current));
      zoom.showModal();
    });
    zoom.querySelector('[data-zoom-prev]')?.addEventListener('click', () => show(at - 1));
    zoom.querySelector('[data-zoom-next]')?.addEventListener('click', () => show(at + 1));
    zoom.addEventListener('keydown', (e) => {
      if (photos.length < 2) return;
      if (e.key === 'ArrowLeft') show(at - 1); else if (e.key === 'ArrowRight') show(at + 1);
    });
  }

  // Cantidad
  const qty = root.querySelector<HTMLInputElement>('[data-qty]');
  const max = stock === null ? 99 : Math.max(1, Math.min(99, stock));
  const clamp = (n: number) => Math.max(1, Math.min(max, Number.isFinite(n) ? Math.floor(n) : 1));
  root.querySelector('[data-qty-dec]')?.addEventListener('click', () => { if (qty) qty.value = String(clamp(Number(qty.value) - 1)); });
  root.querySelector('[data-qty-inc]')?.addEventListener('click', () => { if (qty) qty.value = String(clamp(Number(qty.value) + 1)); });
  qty?.addEventListener('change', () => { qty.value = String(clamp(Number(qty.value))); });

  // Agregar
  const form = root.querySelector<HTMLFormElement>('[data-add-form]');
  form?.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!form.reportValidity()) return; // opciones obligatorias sin elegir: el navegador marca la primera
    const options: Record<string, string> = {};
    form.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-opt-name]').forEach((el) => {
      if (el instanceof HTMLInputElement && el.type === 'radio' && !el.checked) return;
      const v = el.value.trim();
      if (v) options[el.dataset.optName ?? ''] = v;
    });
    const r = addItem(loadCart(slug), {
      id: d.id ?? '', slug: d.slug ?? '', name: d.name ?? 'Producto', price: Number(d.price), image: d.image || null, options, stock,
    }, clamp(Number(qty?.value ?? 1)));
    if (r.full) return showToast('Tu carrito está lleno. Haz el pedido o quita algo para agregar más.');
    if (r.added === 0) return showToast('Ya tienes en tu carrito todas las unidades disponibles.', { href: cartHref, label: 'Ver carrito' });
    saveCart(slug, r.state);
    window.dispatchEvent(new CustomEvent('track:add', { detail: { id: d.id } }));
    const msg = r.capped ? `Agregado (solo hay ${stock} disponibles)` : `Agregado: ${d.name}`;
    if (document.getElementById('mini-cart')) window.dispatchEvent(new CustomEvent('cart:added', { detail: { note: msg } }));
    else showToast(msg, { href: cartHref, label: 'Ver carrito' });
  });

  // Barra fija (solo móvil, por CSS): aparece cuando el botón de agregar sale de la pantalla
  const bar = document.querySelector<HTMLElement>('[data-buybar]');
  const addBtn = form?.querySelector<HTMLElement>('.buy__add');
  if (bar && form && addBtn && 'IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => { bar.hidden = entry?.isIntersecting ?? true; }).observe(addBtn);
    // Reutiliza el mismo envío: si falta elegir una opción obligatoria, el navegador la marca y lleva hasta ella
    bar.querySelector('[data-buybar-add]')?.addEventListener('click', () => form.requestSubmit());
  }
}
