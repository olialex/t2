// Formulario de producto: editor de características, vista previa, avisos de errores y cambios sin guardar.
import { FIELD_KINDS } from '../lib/panel/attributes.ts';
import { DEFAULT_COLOR, fieldsFromRows, newRow, rowsFromFields, validateRows, type Kind, type Row } from '../lib/panel/attr-editor.ts';
import type { BuyerField } from '../lib/catalog/types.ts';
import { formatUsd } from '../lib/money.ts';
import { parseMoney } from '../lib/panel/products.ts';

const form = document.querySelector<HTMLFormElement>('[data-product-form]')!;
const hidden = form.querySelector<HTMLInputElement>('[data-attrs-json]')!;
const host = form.querySelector<HTMLElement>('[data-attrs-editor]')!;
const errors = form.querySelector<HTMLElement>('[data-form-errors]')!;
const dirtyNote = form.querySelector<HTMLElement>('[data-dirty]');

let dirty = false;
let submitting = false;
const markDirty = () => { dirty = true; if (dirtyNote) dirtyNote.hidden = false; };

// ───── Vista previa ─────
const pvName = form.querySelector<HTMLElement>('[data-preview-name]');
const pvPrice = form.querySelector<HTMLElement>('[data-preview-price]');
form.querySelector<HTMLInputElement>('[data-preview-source="name"]')?.addEventListener('input', (e) => {
  if (pvName) pvName.textContent = (e.target as HTMLInputElement).value.trim() || 'Nombre del producto';
});
form.querySelector<HTMLInputElement>('[data-preview-source="price"]')?.addEventListener('input', (e) => {
  const n = parseMoney((e.target as HTMLInputElement).value);
  if (pvPrice) pvPrice.textContent = formatUsd(n ?? 0);
});
// La foto principal cambió (lo avisa product-images.ts)
document.addEventListener('product:primary-image', (e) => {
  const url = (e as CustomEvent<string | null>).detail;
  const media = form.querySelector<HTMLElement>('.preview__card .card__media');
  if (!media) return;
  media.replaceChildren();
  if (url) { const img = document.createElement('img'); img.src = url; img.alt = ''; media.append(img); }
});

// ───── Editor de características ─────
let rows: Row[] = rowsFromFields(JSON.parse(hidden.value || '[]') as BuyerField[]);
const sync = () => { hidden.value = JSON.stringify(fieldsFromRows(rows)); };

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & Record<string, unknown> = {}, ...kids: Array<Node | string>): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'className') node.className = String(v);
    else if (k.startsWith('data-') || k === 'for' || k === 'aria-label' || k === 'role') node.setAttribute(k, String(v));
    else (node as unknown as Record<string, unknown>)[k] = v;
  }
  node.append(...kids);
  return node;
}

function field(id: string, label: string, control: HTMLElement, hint?: string): HTMLElement {
  const wrap = el('div', { className: 'field' }, el('label', { htmlFor: id }, label), control);
  if (hint) { control.setAttribute('aria-describedby', `${id}-h`); wrap.append(el('p', { className: 'field__hint', id: `${id}-h` }, hint)); }
  return wrap;
}

function render(focus?: string): void {
  host.replaceChildren();
  rows.forEach((r, i) => host.append(rowEl(r, i)));
  const add = el('button', { type: 'button', className: 'btn btn--secondary', textContent: rows.length ? 'Agregar otra característica' : 'Agregar una característica' });
  add.addEventListener('click', () => { rows.push(newRow()); sync(); markDirty(); render(`name-${rows.length - 1}`); });
  host.append(add);
  if (focus) host.querySelector<HTMLElement>(`#${focus}`)?.focus();
}

function rowEl(r: Row, i: number): HTMLElement {
  const box = el('fieldset', { className: 'attr' }, el('legend', {}, `Característica ${i + 1}`));
  const upd = (fn: () => void) => () => { fn(); sync(); markDirty(); };

  const name = el('input', { id: `name-${i}`, type: 'text', maxLength: 40, value: r.name, placeholder: 'Ej.: Talla, Color, Marca' });
  name.addEventListener('input', upd(() => { r.name = name.value; }));
  box.append(field(`name-${i}`, 'Nombre', name));

  const kind = el('select', { id: `kind-${i}` });
  for (const [k, label] of Object.entries(FIELD_KINDS)) kind.append(el('option', { value: k, textContent: label, selected: r.kind === k }));
  kind.addEventListener('change', () => { r.kind = kind.value as Kind; sync(); markDirty(); render(`kind-${i}`); });
  box.append(field(`kind-${i}`, 'Qué es', kind));

  if (r.kind === 'text') {
    const v = el('input', { id: `value-${i}`, type: 'text', maxLength: 120, value: r.value, placeholder: 'Ej.: ACME 3000' });
    v.addEventListener('input', upd(() => { r.value = v.value; }));
    box.append(field(`value-${i}`, 'Dato que se muestra', v));
  } else {
    if (r.kind === 'radio') {
      const sw = el('input', { type: 'checkbox', checked: r.swatch });
      sw.addEventListener('change', () => {
        r.swatch = sw.checked;
        if (r.swatch && r.swatchRows.length === 0) r.swatchRows = [{ name: '', color: DEFAULT_COLOR, soldOut: false }];
        sync(); markDirty(); render(`name-${i}`);
      });
      box.append(el('label', { className: 'check' }, sw, el('span', {}, 'Mostrar como muestras de color')));
    }
    if (r.kind === 'radio' && r.swatch) {
      box.append(swatchEl(r, i));
    } else if (r.kind !== 'input') {
      const t = el('textarea', { id: `opts-${i}`, rows: 3, value: r.optionsText, placeholder: 'S\nM\nL' });
      t.addEventListener('input', upd(() => { r.optionsText = t.value; }));
      box.append(field(`opts-${i}`, 'Opciones (una por línea)', t));
    }
    const req = el('input', { type: 'checkbox', checked: r.required });
    req.addEventListener('change', upd(() => { r.required = req.checked; }));
    box.append(el('label', { className: 'check' }, req, el('span', {}, 'El cliente debe elegirla para comprar')));
  }

  const del = el('button', { type: 'button', className: 'btn btn--ghost btn--danger-text', textContent: 'Quitar esta característica' });
  del.setAttribute('aria-label', `Quitar la característica ${i + 1}${r.name ? `: ${r.name}` : ''}`);
  del.addEventListener('click', () => { rows.splice(i, 1); sync(); markDirty(); render(rows.length ? `name-${Math.max(0, i - 1)}` : undefined); });
  box.append(del);
  return box;
}

function swatchEl(r: Row, i: number): HTMLElement {
  const list = el('ul', { className: 'swatches' });
  r.swatchRows.forEach((s, j) => {
    const nm = el('input', { id: `sw-name-${i}-${j}`, type: 'text', maxLength: 40, value: s.name, placeholder: 'Ej.: Rojo' });
    nm.addEventListener('input', () => { s.name = nm.value; sync(); markDirty(); });
    const col = el('input', { id: `sw-col-${i}-${j}`, type: 'color', value: s.color });
    col.addEventListener('input', () => { s.color = col.value; sync(); markDirty(); });
    const out = el('input', { type: 'checkbox', checked: s.soldOut });
    out.addEventListener('change', () => { s.soldOut = out.checked; sync(); markDirty(); });
    const rm = el('button', { type: 'button', className: 'btn btn--ghost btn--danger-text', textContent: 'Quitar' });
    rm.setAttribute('aria-label', `Quitar el color ${j + 1}${s.name ? `: ${s.name}` : ''}`);
    rm.addEventListener('click', () => { r.swatchRows.splice(j, 1); sync(); markDirty(); render(`name-${i}`); });
    list.append(el('li', { className: 'swatch' },
      el('label', { htmlFor: `sw-name-${i}-${j}`, className: 'visually-hidden' }, `Nombre del color ${j + 1}`), nm,
      el('label', { htmlFor: `sw-col-${i}-${j}`, className: 'visually-hidden' }, `Tono del color ${j + 1}`), col,
      el('label', { className: 'check' }, out, el('span', {}, 'Agotado')), rm));
  });
  const add = el('button', { type: 'button', className: 'btn btn--secondary', textContent: 'Agregar color' });
  add.addEventListener('click', () => { r.swatchRows.push({ name: '', color: DEFAULT_COLOR, soldOut: false }); sync(); markDirty(); render(`sw-name-${i}-${r.swatchRows.length - 1}`); });
  return el('div', { className: 'swatches-wrap' }, el('p', { className: 'field__label' }, 'Colores'), list, add);
}

render();

// ───── Envío: validar características y avisar claro ─────
// Las fotos y sus descripciones se guardan al instante: no cuentan como "cambios sin guardar"
form.addEventListener('input', (e) => { if (!(e.target as HTMLElement).closest('[data-images]')) markDirty(); });
form.addEventListener('submit', (e) => {
  sync();
  const problems = validateRows(rows);
  if (problems.length) {
    e.preventDefault();
    errors.replaceChildren(el('p', {}, 'Revisa las características antes de guardar:'), el('ul', {}, ...problems.map((p) => el('li', {}, p))));
    errors.hidden = false;
    errors.focus();
    return;
  }
  errors.hidden = true;
  submitting = true;
  form.querySelector<HTMLButtonElement>('[data-save]')!.disabled = true; // evita guardar dos veces
});

window.addEventListener('beforeunload', (e) => {
  if (dirty && !submitting) { e.preventDefault(); e.returnValue = ''; }
});
