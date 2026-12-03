// Confirmación del pedido. El detalle sale de lo guardado en este navegador al crearlo (no se consulta la base).
import { formatUsd } from '../lib/money.ts';
import { optionsText } from '../lib/cart/cart.ts';

const root = document.querySelector<HTMLElement>('[data-order-page]');
if (root) {
  const code = root.dataset.code ?? '';
  let saved: Record<string, any> | null = null;
  try { saved = JSON.parse(sessionStorage.getItem(`order:${code}`) ?? 'null'); } catch { saved = null; }

  const known = root.querySelector<HTMLElement>('[data-known]')!;
  const unknown = root.querySelector<HTMLElement>('[data-unknown]')!;

  if (saved && saved.code === code && typeof saved.url === 'string' && saved.url.startsWith('https://wa.me/')) {
    const wa = root.querySelector<HTMLAnchorElement>('[data-wa]')!;
    wa.href = saved.url;
    root.querySelector('[data-number]')!.textContent = `#${saved.orderNumber}`;
    root.querySelector('[data-total]')!.textContent = formatUsd(saved.total);
    const ul = root.querySelector('[data-lines]')!;
    for (const i of (Array.isArray(saved.items) ? saved.items : []) as Array<Record<string, any>>) {
      const li = document.createElement('li');
      const opts = i.options ? optionsText(i.options) : '';
      li.textContent = `${i.quantity} × ${i.name}${opts ? ` (${opts})` : ''} — ${formatUsd(i.lineTotal)}`;
      ul.append(li);
    }
    known.hidden = false;
  } else {
    unknown.hidden = false;
  }

  root.querySelector<HTMLButtonElement>('[data-copy]')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget as HTMLButtonElement;
    try { await navigator.clipboard.writeText(code); btn.textContent = 'Código copiado ✓'; }
    catch { btn.textContent = 'Selecciona y copia el código'; }
  });
}
