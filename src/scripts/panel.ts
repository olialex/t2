// Comportamiento común del panel: contador de pedidos pendientes que se refresca solo
// (al abrir, cada 60 s y al volver a la pestaña). Sin sockets ni recargar la página.
const slug = document.body.dataset.tenant ?? '';
let last = 0;

async function refresh(): Promise<void> {
  if (!slug || document.hidden || Date.now() - last < 15_000) return;
  last = Date.now();
  try {
    const res = await fetch(`/api/panel/order-counts?tenant=${encodeURIComponent(slug)}`, { headers: { accept: 'application/json' } });
    if (!res.ok) return;
    const { counts } = (await res.json()) as { counts?: Record<string, number> };
    if (!counts) return;
    document.querySelectorAll<HTMLElement>('[data-badge="pedidos"]').forEach((el) => {
      const n = counts.pending ?? 0;
      el.textContent = String(n);
      el.hidden = n === 0;
    });
    document.querySelectorAll<HTMLElement>('[data-tab-count]').forEach((el) => {
      el.textContent = String(counts[el.dataset.tabCount ?? ''] ?? 0);
    });
  } catch {
    // sin conexión: se intenta en el siguiente ciclo
  }
}

void refresh();
window.setInterval(() => void refresh(), 60_000);
document.addEventListener('visibilitychange', () => void refresh());

// Botones "Eliminar…" de las listas: pasan el id y el nombre al diálogo de confirmación compartido.
document.addEventListener('click', (e) => {
  const btn = (e.target as Element).closest<HTMLElement>('[data-fill-dialog]');
  if (!btn) return;
  const dialog = document.getElementById(btn.dataset.fillDialog ?? '');
  const id = dialog?.querySelector<HTMLInputElement>('input[name="id"]');
  if (id) id.value = btn.dataset.fillId ?? '';
  dialog?.querySelectorAll('[data-fill-name]').forEach((el) => { el.textContent = btn.dataset.fillName ?? ''; });
});
