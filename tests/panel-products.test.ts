import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanFields } from '../src/lib/panel/attributes.ts';
import { fieldsFromRows, newRow, rowsFromFields, validateRows } from '../src/lib/panel/attr-editor.ts';
import { isWebp, makePrimary, moveId, parseMoney, parseProductFilters, parseProductForm, productHref, slugify, cleanAlt } from '../src/lib/panel/products.ts';

const form = (o: Record<string, string>) => ({ get: (k: string) => (k in o ? o[k] : null) });
const OK = { name: '  Camisa   azul ', price_usd: '12,5', stock: '', category_id: '', description: 'Linda' };

test('slugify y dinero', () => {
  assert.equal(slugify('Camisa Azul ñandú!'), 'camisa-azul-nandu');
  assert.equal(slugify('###'), 'producto');
  assert.equal(parseMoney('12,5'), 12.5);
  assert.equal(parseMoney('abc'), null);
  assert.equal(parseMoney('-1'), null);
  assert.equal(parseMoney('10.005'), 10.01);
});

test('parseProductForm: valida y limpia', () => {
  const r = parseProductForm(form(OK)) as any;
  assert.equal(r.values.name, 'Camisa azul');
  assert.equal(r.values.price_usd, 12.5);
  assert.equal(r.values.stock, null); // vacío = sin límite
  assert.equal(r.values.is_active, false);
  assert.equal('attributes' in r.values, false); // si el formulario no las envía, no se tocan
  assert.equal((parseProductForm(form({ ...OK, is_active: 'on', stock: '0' })) as any).values.stock, 0);
  assert.deepEqual(parseProductForm(form({ ...OK, name: '' })), { error: 'nombre' });
  assert.deepEqual(parseProductForm(form({ ...OK, price_usd: 'x' })), { error: 'precio' });
  assert.deepEqual(parseProductForm(form({ ...OK, stock: '-3' })), { error: 'stock' });
  assert.deepEqual(parseProductForm(form({ ...OK, stock: '1.5' })), { error: 'stock' });
  assert.deepEqual(parseProductForm(form({ ...OK, category_id: 'no-uuid' })), { error: 'categoria' });
  assert.deepEqual(parseProductForm(form({ ...OK, attributes_json: '{rota' })), { error: 'caracteristicas' });
  assert.deepEqual(parseProductForm(form({ ...OK, description: 'x'.repeat(5001) })), { error: 'descripcion' });
});

test('características: limpia, descarta inválidas y repetidas', () => {
  const f = cleanFields([
    { name: 'Talla', kind: 'select', options: 'S, M, M, L', required: true },
    { name: 'talla', kind: 'input' },
    { name: 'Modelo', kind: 'text', value: '' },
    { name: 'Marca', kind: 'text', value: 'ACME' },
    { name: 'Color', kind: 'radio', swatch: true, options: ['Rojo'], colors: { Rojo: '#E11D48' }, soldOut: ['Azul'] },
    { name: 'X', kind: 'raro' },
  ]);
  assert.deepEqual(f.map((x) => x.name), ['Talla', 'Marca', 'Color']);
  assert.deepEqual(f[0]!.options, ['S', 'M', 'L']);
  assert.equal(f[0]!.required, true);
  assert.equal(f[2]!.colors?.Rojo, '#e11d48');
  assert.deepEqual(f[2]!.soldOut, []); // Azul no tiene color: se descarta
});

test('editor de características: guardar y volver a abrir no pierde nada', () => {
  const saved = cleanFields([
    { name: 'Talla', kind: 'select', options: ['S', 'M'], required: true },
    { name: 'Color', kind: 'radio', swatch: true, options: ['Rojo'], colors: { Rojo: '#e11d48', Azul: '#0000ff' }, soldOut: ['Azul'] },
    { name: 'Grabado', kind: 'input', required: false },
    { name: 'Marca', kind: 'text', value: 'ACME' },
  ]);
  const again = cleanFields(fieldsFromRows(rowsFromFields(saved)));
  assert.deepEqual(again, saved);
});

test('editor de características: validación en lenguaje llano', () => {
  const r = (o: Partial<ReturnType<typeof newRow>>) => ({ ...newRow(), ...o });
  assert.deepEqual(validateRows([r({ name: 'Talla', optionsText: 'S, M' })]), []);
  assert.match(validateRows([r({ name: '' })])[0]!, /nombre/);
  assert.match(validateRows([r({ name: 'Talla' })])[0]!, /al menos una opción/);
  assert.match(validateRows([r({ name: 'Marca', kind: 'text' })])[0]!, /dato/);
  assert.match(validateRows([r({ name: 'Talla', optionsText: 'S' }), r({ name: 'talla', optionsText: 'M' })])[0]!, /repetido/);
  assert.match(validateRows([r({ name: 'Color', kind: 'radio', swatch: true, swatchRows: [{ name: 'Rojo', color: '#f00000', soldOut: true }] })])[0]!, /color disponible/);
  assert.deepEqual(validateRows([r({ name: 'Grabado', kind: 'input' })]), []);
});

test('filtros de la lista', () => {
  assert.deepEqual(parseProductFilters(new URLSearchParams('')), { q: '', cat: '', estado: '', page: 1 });
  assert.equal(parseProductFilters(new URLSearchParams('estado=agotados')).estado, 'agotados');
  assert.equal(parseProductFilters(new URLSearchParams('estado=hack')).estado, '');
  assert.equal(parseProductFilters(new URLSearchParams('cat=ropa;drop')).cat, '');
  assert.ok(!/[%(),]/.test(parseProductFilters(new URLSearchParams({ q: 'a%b(c),d' })).q));
  const cur = parseProductFilters(new URLSearchParams('q=ana&estado=ocultos&page=2'));
  assert.equal(productHref('/p', { estado: '' }, cur), '/p?q=ana');
  assert.equal(productHref('/p', { page: 3 }, cur), '/p?q=ana&estado=ocultos&page=3');
});

test('fotos: WebP real, orden y principal', () => {
  const webp = new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50]);
  assert.equal(isWebp(webp), true);
  assert.equal(isWebp(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 0, 0, 0, 0])), false);
  assert.equal(isWebp(new Uint8Array(3)), false);
  assert.deepEqual(moveId(['a', 'b', 'c'], 'b', 'up'), ['b', 'a', 'c']);
  assert.deepEqual(moveId(['a', 'b', 'c'], 'a', 'up'), ['a', 'b', 'c']);
  assert.deepEqual(moveId(['a', 'b', 'c'], 'c', 'down'), ['a', 'b', 'c']);
  assert.deepEqual(makePrimary(['a', 'b', 'c'], 'c'), ['c', 'a', 'b']);
  assert.deepEqual(makePrimary(['a', 'b'], 'zzz'), ['a', 'b']);
  assert.equal(cleanAlt('  <b>Hola</b>   mundo '), 'b Hola /b mundo');
});
