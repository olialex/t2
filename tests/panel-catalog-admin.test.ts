import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CATEGORY_ERRORS, categoryDbError, moveWithin, parseCategoryForm } from '../src/lib/panel/categories.ts';
import { cleanCollectionName, diffMembership, isMissingTable, uniqueUuids } from '../src/lib/panel/collections.ts';
import { parseOfferForm, previewPrice, venezuelaToIso, offerErrorKey } from '../src/lib/panel/offers.ts';
import { createCategory, deleteCategory, moveCategory, updateCategory } from '../src/lib/panel/categories-data.ts';
import { createCollection, setCollectionProducts, setProductCollections } from '../src/lib/panel/collections-data.ts';
import { runOffer } from '../src/lib/panel/offers-data.ts';

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const form = (o: Record<string, unknown>) => ({ get: (k: string) => (k in o ? (Array.isArray(o[k]) ? (o[k] as unknown[])[0] : o[k]) : null), getAll: (k: string) => (Array.isArray(o[k]) ? (o[k] as unknown[]) : k in o ? [o[k]] : []) });

function fake(answer: (table: string, ops: string[]) => any, rpc: any = { data: 1, error: null }) {
  const log: Array<{ table: string; ops: string[] }> = [];
  const from = (table: string) => {
    const ops: string[] = [];
    const q: any = new Proxy({}, { get(_t, p: string) { if (p === 'then') return (res: any) => { log.push({ table, ops }); res(answer(table, ops)); }; return (...a: unknown[]) => { ops.push(`${p}(${a.map((x) => JSON.stringify(x)).join(',')})`); return q; }; } });
    return q;
  };
  return { db: { from, rpc: (n: string, a: unknown) => { log.push({ table: `rpc:${n}`, ops: [JSON.stringify(a)] }); return Promise.resolve(rpc); } } as any, log };
}
const has = (log: Array<{ table: string; ops: string[] }>, table: string, re: RegExp) => log.some((l) => l.table === table && re.test(l.ops.join(' ')));

test('categorías: formulario y orden', () => {
  assert.deepEqual(parseCategoryForm(form({ name: '  Camisas  ', parent_id: '' })), { values: { name: 'Camisas', parent_id: null } });
  assert.deepEqual(parseCategoryForm(form({ name: '' })), { error: 'nombre' });
  assert.deepEqual(parseCategoryForm(form({ name: 'x'.repeat(81) })), { error: 'nombre' });
  assert.deepEqual(parseCategoryForm(form({ name: 'A', parent_id: 'zzz' })), { error: 'padre' });
  assert.deepEqual(moveWithin(['a', 'b', 'c'], 'c', 'up'), ['a', 'c', 'b']);
  assert.deepEqual(moveWithin(['a', 'b', 'c'], 'a', 'up'), ['a', 'b', 'c']);
  assert.deepEqual(moveWithin(['a', 'b', 'c'], 'zz', 'down'), ['a', 'b', 'c']);
});

test('categorías: errores de la base se explican en español', () => {
  assert.equal(categoryDbError({ code: '23514', message: 'Solo se permiten 2 niveles de categorías (padre → subcategoría)' }), 'nivel');
  assert.equal(categoryDbError({ code: '23514', message: 'Esta categoría ya tiene subcategorías; no puede pasar a ser subcategoría' }), 'hijas');
  assert.equal(categoryDbError({ code: '23503', message: 'x' }), 'padre');
  assert.equal(categoryDbError({ code: '42501', message: 'x' }), 'guardar');
  for (const k of ['nombre', 'padre', 'nivel', 'hijas', 'guardar']) assert.ok(CATEGORY_ERRORS[k]);
});

test('categoría: crear con padre, sin padre y con nombre repetido', async () => {
  const a = fake((t, ops) => (t === 'categories' && ops[0]?.startsWith('insert') ? { data: { id: U(1) }, error: null } : { data: [{ sort_order: 3 }], count: 2 }));
  assert.deepEqual(await createCategory(a.db, 't1', { name: 'Camisas', parent_id: U(9) }), { ok: true, id: U(1) });
  const ins = JSON.parse(a.log.find((l) => l.ops[0]?.startsWith('insert'))!.ops[0]!.slice(7, -1));
  assert.equal(ins.parent_id, U(9)); assert.equal(ins.tenant_id, 't1'); assert.equal(ins.sort_order, 4); assert.equal(ins.slug, 'camisas');
  const b = fake((_t, ops) => (ops[0]?.startsWith('insert') ? { data: { id: U(2) }, error: null } : { data: [], count: 0 }));
  await createCategory(b.db, 't1', { name: 'Ropa', parent_id: null });
  assert.equal('parent_id' in JSON.parse(b.log.find((l) => l.ops[0]?.startsWith('insert'))!.ops[0]!.slice(7, -1)), false); // funciona aunque la columna no exista
  let n = 0;
  const c = fake((_t, ops) => (ops[0]?.startsWith('insert') ? (++n === 1 ? { data: null, error: { code: '23505' } } : { data: { id: U(3) }, error: null }) : { data: [], count: 0 }));
  assert.equal((await createCategory(c.db, 't1', { name: 'Ropa', parent_id: null })).ok, true);
  const full = fake(() => ({ data: [], count: 200 }));
  assert.deepEqual(await createCategory(full.db, 't1', { name: 'X', parent_id: null }), { ok: false, error: 'limite' });
});

test('categoría: editar valida y traduce el trigger de 2 niveles', async () => {
  const self = fake(() => ({ data: [{ id: U(1) }], error: null }));
  assert.deepEqual(await updateCategory(self.db, 't1', U(1), { name: 'A', parent_id: U(1) }), { ok: false, error: 'padre' });
  assert.equal(self.log.length, 0);
  const deep = fake(() => ({ data: null, error: { code: '23514', message: 'Solo se permiten 2 niveles de categorías' } }));
  assert.deepEqual(await updateCategory(deep.db, 't1', U(1), { name: 'A', parent_id: U(2) }), { ok: false, error: 'nivel' });
  const ok = fake(() => ({ data: [{ id: U(1) }], error: null }));
  assert.equal((await updateCategory(ok.db, 't1', U(1), { name: 'A', parent_id: null, is_active: false })).ok, true);
  assert.match(ok.log[0]!.ops.join(' '), /eq\("tenant_id","t1"\)/);
});

test('categoría: borrar exige que no tenga hijas; los productos quedan sin categoría', async () => {
  const kids = fake((t, ops) => (t === 'categories' && ops.some((o) => o.includes('"parent_id"')) ? { count: 2 } : { error: null }));
  assert.deepEqual(await deleteCategory(kids.db, 't1', U(1)), { ok: false, error: 'hijas' });
  assert.equal(has(kids.log, 'products', /update/), false); // no tocó nada
  const ok = fake((t, ops) => (t === 'categories' && ops.some((o) => o.includes('"parent_id"')) ? { count: 0 } : { error: null }));
  assert.deepEqual(await deleteCategory(ok.db, 't1', U(1)), { ok: true });
  assert.ok(has(ok.log, 'products', /update\(\{"category_id":null\}\)/));
});

test('categoría: mover renumera solo a sus hermanas', async () => {
  const written: string[] = [];
  const db = fake((t, ops) => {
    if (t === 'categories' && ops[0]?.startsWith('update')) { written.push(ops.join(' ')); return { error: null }; }
    if (ops.some((o) => o.startsWith('is('))) return { data: [{ id: U(1), sort_order: 0 }, { id: U(2), sort_order: 1 }, { id: U(3), sort_order: 2 }] };
    return { data: [{ id: U(2), name: 'B', slug: 'b', is_active: true, parent_id: null }], error: null };
  });
  assert.deepEqual(await moveCategory(db.db, 't1', U(2), 'up'), { ok: true, id: U(2) });
  assert.equal(written.length, 3);
  assert.ok(written[0]!.includes(JSON.stringify(U(2))) && written[0]!.includes('"sort_order":0'));
});

test('colecciones: nombre, ids y migración faltante', () => {
  assert.equal(cleanCollectionName('  Juvenil  '), 'Juvenil');
  assert.equal(cleanCollectionName(''), null);
  assert.equal(cleanCollectionName('x'.repeat(61)), null);
  assert.deepEqual(uniqueUuids([U(1), U(1), 'x', U(2)]), [U(1), U(2)]);
  assert.equal(isMissingTable({ code: '42P01' }), true);
  assert.equal(isMissingTable({ message: 'Could not find the table in the schema cache' }), true);
  assert.equal(isMissingTable({ code: '42501' }), false);
});

test('colecciones: solo se tocan los productos que se mostraron', () => {
  // se mostraron 1,2,3; marcaron 2,3 y el 9 (que no se mostró); la colección ya tenía 1 y 7 (7 no se mostró)
  const d = diffMembership([U(1), U(2), U(3)], [U(2), U(3), U(9)], [U(1), U(7)]);
  assert.deepEqual(d.add, [U(2), U(3)]);
  assert.deepEqual(d.remove, [U(1)]); // el 7 se conserva
});

test('colecciones: set_products filtra por tienda y aplica solo la diferencia', async () => {
  const db = fake((t, ops) => {
    if (t === 'collections') return { data: { id: U(5) } };
    if (t === 'products') return { data: [{ id: U(1) }, { id: U(2) }] }; // el U(3) es de otra tienda
    if (t === 'product_collections' && ops[0]?.startsWith('select')) return { data: [{ product_id: U(1) }] };
    return { error: null };
  });
  const r = await setCollectionProducts(db.db, 't1', U(5), [U(1), U(2), U(3)], [U(2), U(3)]);
  assert.equal(r.ok, true);
  assert.ok(has(db.log, 'product_collections', new RegExp(`insert\\(\\[\\{"tenant_id":"t1","product_id":"${U(2)}"`)));
  assert.ok(!has(db.log, 'product_collections', new RegExp(U(3)))); // jamás inserta un producto ajeno
  assert.ok(has(db.log, 'product_collections', /delete/)); // el U(1) se quitó
  const none = fake(() => ({ data: null }));
  assert.deepEqual(await setCollectionProducts(none.db, 't1', U(5), [], []), { ok: false, error: 'invalido' });
});

test('colecciones: crear (nombre repetido, límite, migración) y producto → máx. 12', async () => {
  const dup = fake((_t, ops) => (ops[0]?.startsWith('insert') ? { data: null, error: { code: '23505', message: 'duplicate key ... name' } } : { count: 0 }));
  assert.deepEqual(await createCollection(dup.db, 't1', 'Juvenil'), { ok: false, error: 'repetida' });
  const full = fake(() => ({ count: 40 }));
  assert.deepEqual(await createCollection(full.db, 't1', 'X'), { ok: false, error: 'limite' });
  const missing = fake((_t, ops) => (ops[0]?.startsWith('insert') ? { data: null, error: { code: '42P01', message: 'x' } } : { count: 0 }));
  assert.deepEqual(await createCollection(missing.db, 't1', 'X'), { ok: false, error: 'migracion' });
  const many = Array.from({ length: 20 }, (_, i) => U(i + 1));
  const db = fake((t, ops) => (t === 'collections' ? { data: many.slice(0, 12).map((id) => ({ id })) } : ops[0]?.startsWith('select') ? { data: [] } : { error: null }));
  await setProductCollections(db.db, 't1', U(99), many);
  const inserted = db.log.find((l) => l.table === 'product_collections' && l.ops[0]?.startsWith('insert'))!;
  assert.equal(JSON.parse(inserted.ops[0]!.slice(7, -1)).length, 12);
});

test('ofertas: formulario', () => {
  const now = Date.parse('2026-11-22T12:00:00Z');
  assert.deepEqual(parseOfferForm(form({ ids: [U(1), U(1), 'x'], percent: '20' }), now), { kind: 'apply', ids: [U(1)], percent: 20, ends: null });
  assert.deepEqual(parseOfferForm(form({ ids: [] , percent: '20' }), now), { error: 'sin_productos' });
  for (const bad of ['0', '91', '5.5', 'abc', '', '-3']) assert.deepEqual(parseOfferForm(form({ ids: [U(1)], percent: bad }), now), { error: 'porcentaje' }, bad);
  assert.deepEqual(parseOfferForm(form({ ids: [U(1)], action: 'end' }), now), { kind: 'end', ids: [U(1)] }); // quitar no pide porcentaje
  assert.deepEqual(parseOfferForm(form({ ids: [U(1)], percent: '10', ends: '2020-01-01T10:00' }), now), { error: 'fecha' });
  assert.deepEqual(parseOfferForm(form({ ids: [U(1)], percent: '10', ends: 'mañana' }), now), { error: 'fecha' });
  const ok = parseOfferForm(form({ ids: [U(1)], percent: '10', ends: '2026-12-24T18:00' }), now) as any;
  assert.equal(ok.ends, '2026-12-24T22:00:00.000Z'); // 18:00 en Venezuela = 22:00 UTC
});

test('ofertas: zona horaria, precio de vista previa y errores de la base', () => {
  assert.equal(venezuelaToIso('2026-12-24T18:00', 0), '2026-12-24T22:00:00.000Z');
  assert.equal(previewPrice(12.5, 20), 10);
  assert.equal(previewPrice(0.01, 90), 0.01);
  assert.equal(previewPrice(100, 33), 67);
  assert.equal(offerErrorKey({ message: 'FECHA_INVALIDA' }), 'fecha');
  assert.equal(offerErrorKey({ message: 'PORCENTAJE_INVALIDO' }), 'porcentaje');
  assert.equal(offerErrorKey({ message: 'otra cosa' }), 'guardar');
});

test('ofertas: llama a las funciones SQL con la tienda correcta', async () => {
  const a = fake(() => ({}), { data: 3, error: null });
  assert.deepEqual(await runOffer(a.db, 't1', { kind: 'apply', ids: [U(1)], percent: 15, ends: null }), { ok: true, n: 3 });
  assert.deepEqual(JSON.parse(a.log[0]!.ops[0]!), { p_tenant_id: 't1', p_ids: [U(1)], p_percent: 15, p_ends: null });
  assert.equal(a.log[0]!.table, 'rpc:apply_offer');
  await runOffer(a.db, 't1', { kind: 'end', ids: [U(1)] });
  assert.equal(a.log[1]!.table, 'rpc:end_offer');
  const bad = fake(() => ({}), { data: null, error: { message: 'FECHA_INVALIDA' } });
  assert.deepEqual(await runOffer(bad.db, 't1', { kind: 'end', ids: [U(1)] }), { ok: false, error: 'fecha' });
});
