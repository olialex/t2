// Lista de productos con casillas: buscar, marcar/quitar los que se ven y contador. Sin JavaScript sigue funcionando
// (se marcan a mano y se guarda).
document.querySelectorAll<HTMLElement>('[data-picker]').forEach((root) => {
  const q = root.querySelector<HTMLInputElement>('[data-q]');
  const items = [...root.querySelectorAll<HTMLElement>('[data-name]')];
  const count = root.querySelector<HTMLElement>('[data-count]');
  const visible = () => items.filter((i) => !i.hidden);
  const boxes = (list: HTMLElement[]) => list.map((i) => i.querySelector<HTMLInputElement>('input[type="checkbox"]')!).filter(Boolean);

  const update = () => {
    if (!count) return;
    const total = boxes(items).filter((b) => b.checked).length;
    count.textContent = `${total} marcado${total === 1 ? '' : 's'}`;
  };
  q?.addEventListener('keydown', (e) => { if (e.key === 'Enter') e.preventDefault(); });
  q?.addEventListener('input', () => {
    const term = q.value.trim().toLowerCase();
    items.forEach((i) => { i.hidden = term !== '' && !(i.dataset.name ?? '').includes(term); });
    const none = root.querySelector<HTMLElement>('[data-none-found]');
    if (none) none.hidden = visible().length > 0;
  });
  root.querySelector('[data-all]')?.addEventListener('click', () => { boxes(visible()).forEach((b) => { b.checked = true; }); update(); });
  root.querySelector('[data-none]')?.addEventListener('click', () => { boxes(visible()).forEach((b) => { b.checked = false; }); update(); });
  root.addEventListener('change', update);
  update();
});
