// Existencias: los cambios se acumulan y se guardan JUNTOS con un solo botón ("Guardar cambios").
// Sin JavaScript, cada fila sigue funcionando con su propio botón "Guardar" (redirección).
type Row = { form: HTMLFormElement; input: HTMLInputElement; msg: HTMLElement; saved: string };

export {}; // módulo propio: así sus nombres no chocan con los de otros scripts

const forms = Array.from(document.querySelectorAll<HTMLFormElement>('[data-stock-form]'));

if (forms.length > 0) {
  document.documentElement.classList.add('stock-staged'); // oculta los botones "Guardar" de cada fila
  const tenant = forms[0]!.querySelector<HTMLInputElement>('input[name="tenant"]')!.value;

  const rows: Row[] = forms.map((form) => {
    const input = form.querySelector<HTMLInputElement>('.stepper__input')!;
    return { form, input, msg: form.querySelector<HTMLElement>('[data-msg]')!, saved: input.dataset.saved ?? '' };
  });
  const idOf = (r: Row) => r.form.querySelector<HTMLInputElement>('input[name="product_id"]')!.value;
  const isDirty = (r: Row) => r.input.value !== '' && r.input.value !== r.saved;
  const dirtyRows = () => rows.filter(isDirty);

  // Barra fija inferior con el resumen y los botones
  const bar = document.createElement('div');
  bar.className = 'stockbar';
  bar.hidden = true;
  bar.setAttribute('role', 'region');
  bar.setAttribute('aria-label', 'Cambios sin guardar');
  bar.innerHTML =
    '<p class="stockbar__text" role="status" aria-live="polite"></p>' +
    '<button type="button" class="btn btn--ghost" data-discard>Descartar</button>' +
    '<button type="button" class="btn btn--primary" data-saveall>Guardar cambios</button>';
  document.body.append(bar);
  const text = bar.querySelector<HTMLElement>('.stockbar__text')!;
  const discard = bar.querySelector<HTMLButtonElement>('[data-discard]')!;
  const saveAll = bar.querySelector<HTMLButtonElement>('[data-saveall]')!;
  let saving = false;

  const refresh = (note?: string) => {
    const n = dirtyRows().length;
    rows.forEach((r) => {
      const d = isDirty(r);
      r.form.classList.toggle('stock--dirty', d);
      if (d && !saving && (r.msg.textContent === '' || r.msg.textContent === 'Guardado')) r.msg.textContent = 'Sin guardar';
      else if (!d && r.msg.textContent === 'Sin guardar') r.msg.textContent = '';
    });
    bar.hidden = n === 0 && !note;
    text.textContent = note ?? (n === 1 ? '1 cambio sin guardar' : `${n} cambios sin guardar`);
    saveAll.disabled = saving || n === 0;
    discard.disabled = saving || n === 0;
  };

  rows.forEach((r) => {
    r.input.addEventListener('input', () => { r.input.value = r.input.value.replace(/\D+/g, ''); r.msg.textContent = ''; refresh(); });
    r.input.addEventListener('focus', () => r.input.select());
    // El botón de la fila está desactivado, y así el navegador ignora Enter: se atiende aquí
    r.input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); void save(); } });
    r.form.querySelectorAll<HTMLButtonElement>('[data-step]').forEach((b) =>
      b.addEventListener('click', () => {
        const n = Math.max(0, (Number.parseInt(r.input.value || '0', 10) || 0) + Number(b.dataset.step));
        r.input.value = String(n);
        r.msg.textContent = '';
        refresh();
      }),
    );
    // Enter dentro de una fila: guarda todo (no recarga la página)
    r.form.addEventListener('submit', (e) => { e.preventDefault(); void save(); });
  });

  discard.addEventListener('click', () => {
    rows.forEach((r) => { r.input.value = r.saved; r.msg.textContent = ''; });
    refresh();
  });
  saveAll.addEventListener('click', () => void save());

  async function save() {
    const todo = dirtyRows();
    if (saving || todo.length === 0) return;
    saving = true;
    todo.forEach((r) => { r.msg.textContent = 'Guardando…'; });
    refresh(`Guardando ${todo.length}…`);
    try {
      const res = await fetch('/api/panel/stock-batch', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ tenant, changes: todo.map((r) => ({ id: idOf(r), stock: r.input.value })) }),
      });
      const data = (await res.json().catch(() => ({}))) as { results?: Array<{ id: string; ok: boolean; stock?: number; message?: string }>; error?: string };
      if (!res.ok || !data.results) throw new Error(data.error ?? 'No se pudo guardar.');
      let ok = 0;
      const byId = new Map(data.results.map((x) => [x.id, x]));
      todo.forEach((r) => {
        const x = byId.get(idOf(r));
        if (x?.ok) {
          r.saved = String(x.stock);
          r.input.dataset.saved = r.saved;
          r.input.value = r.saved;
          r.msg.textContent = 'Guardado';
          const now = r.form.closest('.stock-row, .prow')?.querySelector('[data-now]');
          if (now) now.textContent = r.saved;
          ok++;
        } else {
          r.msg.textContent = x?.message ?? 'No se pudo guardar.';
        }
      });
      saving = false;
      const failed = todo.length - ok;
      refresh(failed === 0 ? (ok === 1 ? 'Se guardó 1 cambio.' : `Se guardaron ${ok} cambios.`) : `Se guardaron ${ok}; ${failed} no se pudieron guardar. Revisa los avisos en rojo.`);
      if (failed === 0) setTimeout(() => { if (!saving) refresh(); }, 2500);
    } catch (e) {
      saving = false;
      todo.forEach((r) => { r.msg.textContent = 'Sin guardar'; });
      refresh(e instanceof Error && !(e instanceof TypeError) && e.message ? e.message : 'Sin conexión. Inténtalo otra vez.');
    }
  }

  // Aviso si intentas salir con cambios pendientes
  window.addEventListener('beforeunload', (e) => {
    if (dirtyRows().length > 0) { e.preventDefault(); e.returnValue = ''; }
  });
}
