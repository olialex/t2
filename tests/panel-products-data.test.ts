import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addImage, adjustStock, changeImage, createProduct, deleteProduct, listProducts, setActive, updateProduct } from '../src/lib/panel/products-data.ts';

const ID = '11111111-1111-4111-8111-111111111111';
const IMG = '22222222-2222-4222-8222-222222222222';
const VALUES = { name: 'Camisa', description: '', price_usd: 10, stock: null, category_id: null, is_active: true, is_featured: false };

// Cliente falso: guarda cada consulta (tabla + operaciones) y responde con `answer`.
function fake(answer: (table: string, ops: string[]) => any, rpcAnswer: any = { data: true, error: null }) {
  const log: Array<{ table: string; ops: string[] }> = [];
  const removed: string[][] = [];
  const uploaded: string[] = [];
  const from = (table: string) => {
    const ops: string[] = [];
    const q: any = new Proxy({}, {
      get(_t, prop: string) {
        if (prop === 'then') return (res: (v: unknown) => void) => { log.push({ table, ops }); res(answer(table, ops)); };
        return (...a: unknown[]) => { ops.push(`${prop}(${a.map((x) => JSON.stringify(x)).join(',')})`); return q; };
      },
    });
    return q;
  };
  const db: any = {
    from,
    rpc: (name: string, args: unknown) => { log.push({ table: `rpc:${name}`, ops: [JSON.stringify(args)] }); return Promise.resolve(rpcAnswer); },
    storage: { from: () => ({ upload: (p: string) => { uploaded.push(p); return Promise.resolve({ error: null }); }, remove: (p: string[]) => { removed.push(p); return Promise.resolve({ error: null }); } }) },
  };
  return { db, log, removed, uploaded };
}

test('crear: si el nombre ya existe reintenta con sufijo; otros errores no se reintentan', async () => {
  let n = 0;
  const a = fake((t, ops) => (t === 'products' && ops[0]?.startsWith('insert') ? (++n === 1 ? { data: null, error: { code: '23505' } } : { data: { id: ID }, error: null }) : { data: null }));
  assert.deepEqual(await createProduct(a.db, 't1', VALUES), { ok: true, id: ID });
  const slugs = a.log.filter((l) => l.ops[0]?.startsWith('insert')).map((l) => JSON.parse(l.ops[0]!.slice(7, -1)).slug);
  assert.equal(slugs[0], 'camisa');
  assert.match(slugs[1], /^camisa-[a-z0-9]{1,4}$/);
  assert.equal(JSON.parse(a.log.find((l) => l.ops[0]?.startsWith('insert'))!.ops[0]!.slice(7, -1)).tenant_id, 't1');
  const b = fake(() => ({ data: null, error: { code: '42501' } }));
  assert.deepEqual(await createProduct(b.db, 't1', VALUES), { ok: false, error: 'guardar' });
  assert.equal(b.log.filter((l) => l.ops[0]?.startsWith('insert')).length, 1);
});

test('crear/editar: la categoría debe ser de la misma tienda', async () => {
  const none = fake(() => ({ data: null, error: null }));
  const cat = '33333333-3333-4333-8333-333333333333';
  assert.deepEqual(await createProduct(none.db, 't1', { ...VALUES, category_id: cat }), { ok: false, error: 'categoria' });
  assert.deepEqual(await updateProduct(none.db, 't1', ID, { ...VALUES, category_id: cat }), { ok: false, error: 'categoria' });
  assert.ok(none.log[0]!.ops.join(' ').includes('"tenant_id","t1"'));
});

test('editar y mostrar/ocultar: siempre filtran por tienda', async () => {
  const ok = fake(() => ({ data: [{ id: ID }], error: null }));
  assert.deepEqual(await updateProduct(ok.db, 't1', ID, VALUES), { ok: true, id: ID });
  assert.equal(await setActive(ok.db, 't1', ID, false), true);
  assert.ok(ok.log.every((l) => l.ops.join(' ').includes('eq("tenant_id","t1")')));
  const none = fake(() => ({ data: [], error: null })); // el producto es de otra tienda
  assert.deepEqual(await updateProduct(none.db, 't1', ID, VALUES), { ok: false, error: 'guardar' });
  assert.equal(await setActive(none.db, 't1', ID, true), false);
  assert.equal(await setActive(none.db, 't1', 'no-uuid', true), false);
});

test('lista: filtros de estado, búsqueda y categoría (incluye hijas)', async () => {
  const cats: any[] = [{ id: 'p', name: 'Ropa', slug: 'ropa', is_active: true, parent_id: null }, { id: 'h', name: 'Camisas', slug: 'camisas', is_active: true, parent_id: 'p' }];
  const a = fake(() => ({ data: [], count: 0, error: null }));
  await listProducts(a.db, 't1', { q: 'cam', cat: 'ropa', estado: 'pocas', page: 2 }, cats);
  const ops = a.log[0]!.ops.join(' ');
  assert.match(ops, /ilike\("name","%cam%"\)/);
  assert.match(ops, /in\("category_id",\["p","h"\]\)/);
  assert.match(ops, /gt\("stock",0\)/); assert.match(ops, /lte\("stock",5\)/);
  assert.match(ops, /range\(20,39\)/);
  const none = await listProducts(a.db, 't1', { q: '', cat: 'no-existe', estado: '', page: 1 }, cats);
  assert.deepEqual(none, { rows: [], total: 0, failed: false });
});

test('borrar: si está en pedidos avisa; las fotos usadas por otra pieza se conservan', async () => {
  const inOrders = fake((t, ops) => (t === 'products' && ops[0]?.startsWith('delete') ? { error: { code: '23503' } } : { data: [] }));
  assert.deepEqual(await deleteProduct(inOrders.db, 't1', ID), { ok: false, error: 'pedidos' });
  assert.equal(inOrders.removed.length, 0);

  const shared = fake((t, ops) => {
    if (t === 'product_images' && ops[0]?.startsWith('select("id, path_full')) return { data: [{ id: IMG, path_full: 't1/a.webp', path_thumb: 't1/a_t.webp' }] };
    if (t === 'media_files') return { data: [{ id: 'm' }] }; // está en la biblioteca
    return { data: [], error: null };
  });
  assert.deepEqual(await deleteProduct(shared.db, 't1', ID), { ok: true });
  assert.equal(shared.removed.length, 0);

  const alone = fake((t, ops) => (t === 'product_images' && ops[0]?.startsWith('select("id, path_full') ? { data: [{ id: IMG, path_full: 't1/a.webp', path_thumb: 't1/a_t.webp' }] } : { data: [], error: null }));
  await deleteProduct(alone.db, 't1', ID);
  assert.deepEqual(alone.removed, [['t1/a.webp', 't1/a_t.webp']]);
});

test('fotos: tope de 8, rutas dentro de la tienda y producto ajeno rechazado', async () => {
  const bytes = new Uint8Array([1]);
  const other = fake((t) => (t === 'products' ? { data: null } : { data: [] }));
  assert.deepEqual(await addImage(other.db, 't1', ID, bytes, bytes), { ok: false, error: 'Producto no encontrado.', status: 404 });
  const full = fake((t) => (t === 'products' ? { data: { id: ID, name: 'x' } } : { data: Array.from({ length: 8 }, (_, i) => ({ id: `i${i}`, sort_order: i })) }));
  const r = await addImage(full.db, 't1', ID, bytes, bytes) as any;
  assert.equal(r.ok, false); assert.match(r.error, /Máximo 8/);
  assert.equal(full.uploaded.length, 0);
  const free = fake((t) => (t === 'products' ? { data: { id: ID, name: 'x' } } : { data: [], error: null }));
  const ok = await addImage(free.db, 't1', ID, bytes, bytes);
  assert.equal(ok.ok, true);
  assert.equal(free.uploaded.length, 2);
  assert.ok(free.uploaded.every((p) => p.startsWith(`t1/${ID}/`) && p.endsWith('.webp')));
});

test('fotos: borrar renumera y foto ajena = 404', async () => {
  const mine = fake((t, ops) => {
    if (t === 'product_images' && ops.some((o) => o.startsWith('maybeSingle'))) return { data: { id: IMG, product_id: ID, path_full: 't1/a.webp', path_thumb: 't1/a_t.webp' } };
    return { data: [], error: null };
  });
  const r = await changeImage(mine.db, 't1', IMG, { type: 'delete' });
  assert.equal(r.ok, true);
  assert.deepEqual(mine.removed, [['t1/a.webp', 't1/a_t.webp']]);
  const foreign = fake(() => ({ data: null }));
  assert.deepEqual(await changeImage(foreign.db, 't1', IMG, { type: 'primary' }), { ok: false, error: 'Foto no encontrada.', status: 404 });
  assert.deepEqual(await changeImage(foreign.db, 't1', 'no-uuid', { type: 'delete' }), { ok: false, error: 'Foto no encontrada.', status: 404 });
});

test('existencias: valida y traduce los errores de la función SQL', async () => {
  const ok = fake(() => ({}), { data: null, error: null });
  assert.deepEqual(await adjustStock(ok.db, 't1', ID, '12'), { ok: true, stock: 12 });
  assert.match(ok.log[0]!.ops[0]!, /"p_new_stock":12/);
  for (const bad of ['-1', '1.5', '', 'abc', '99999999']) assert.deepEqual(await adjustStock(ok.db, 't1', ID, bad), { ok: false, error: 'invalido' }, bad);
  assert.deepEqual(await adjustStock(ok.db, 't1', 'no-uuid', '1'), { ok: false, error: 'invalido' });
  const no = fake(() => ({}), { data: null, error: { message: 'forbidden' } });
  assert.deepEqual(await adjustStock(no.db, 't1', ID, '1'), { ok: false, error: 'permiso' });
  const gone = fake(() => ({}), { data: null, error: { message: 'not_found' } });
  assert.deepEqual(await adjustStock(gone.db, 't1', ID, '1'), { ok: false, error: 'noexiste' });
});
