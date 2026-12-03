import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getCategories, searchCatalog } from '../src/lib/catalog/queries.ts';
import type { Category, Filters } from '../src/lib/catalog/types.ts';
import { parseFilters } from '../src/lib/catalog/filters.ts';

// Cliente falso de Supabase: registra consultas y responde lo que digan los manejadores.
function fakeDb(h: { table?: (t: string, cols: string) => { data?: unknown; error?: { code: string; message: string } }; rpc?: (n: string, a: any) => { data?: unknown; error?: { message: string } } }) {
  const calls: Array<{ rpc?: string; args?: any; table?: string; cols?: string }> = [];
  const from = (table: string) => {
    let cols = '';
    const q: any = {
      select(c: string) { cols = c; return q; },
      eq() { return q; }, in() { return q; }, order() { return q; }, not() { return q; }, limit() { return q; },
      then(res: (v: unknown) => void) { calls.push({ table, cols }); res(h.table?.(table, cols) ?? { data: [] }); },
    };
    return q;
  };
  const rpc = async (name: string, args: any) => { calls.push({ rpc: name, args }); return h.rpc?.(name, args) ?? { data: null }; };
  return { db: { from, rpc } as any, calls };
}

const cats: Category[] = [
  { id: 'p', slug: 'ropa', name: 'Ropa', is_active: true, parent_id: null },
  { id: 'h', slug: 'camisas', name: 'Camisas', is_active: true, parent_id: 'p' },
  { id: 'z', slug: 'calzado', name: 'Calzado', is_active: true, parent_id: null },
];
const f = (qs: string): Filters => parseFilters(new URLSearchParams(qs));

test('getCategories: si parent_id no existe aún, reintenta sin esa columna', async () => {
  const { db, calls } = fakeDb({
    table: (_t, cols) => (cols.includes('parent_id') ? { error: { code: '42703', message: 'column does not exist' } } : { data: [{ id: '1', slug: 'a', name: 'A', is_active: true }] }),
  });
  const res = await getCategories(db, 't1');
  assert.equal(res.length, 1);
  assert.equal(calls.length, 2);
});

test('searchCatalog: un padre se convierte en padre + hijas', async () => {
  const { db, calls } = fakeDb({ rpc: () => ({ data: { ids: [], total: 0 } }) });
  await searchCatalog(db, 't1', f('cat=ropa'), cats, []);
  const rpc = calls.find((c) => c.rpc === 'catalog_search')!;
  assert.deepEqual([...rpc.args.p_category_ids].sort(), ['h', 'p']);
  assert.equal(rpc.args.p_tenant_id, 't1');
});

test('searchCatalog: categoría inexistente = sin resultados y sin consultar', async () => {
  const { db, calls } = fakeDb({});
  const r = await searchCatalog(db, 't1', f('cat=nada'), cats, []);
  assert.deepEqual(r.products, []);
  assert.equal(calls.length, 0);
});

test('searchCatalog: colección inexistente = sin resultados', async () => {
  const { db, calls } = fakeDb({});
  const r = await searchCatalog(db, 't1', f('col=nada'), cats, [{ id: 'c1', slug: 'verano', name: 'V', is_active: true }]);
  assert.equal(r.total, 0);
  assert.equal(calls.length, 0);
});

test('searchCatalog: respeta el orden de la función SQL y adjunta imágenes', async () => {
  const { db } = fakeDb({
    rpc: () => ({ data: { ids: ['b', 'a'], total: 2 } }),
    table: (t) =>
      t === 'products'
        ? { data: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }] }
        : { data: [{ product_id: 'b', path_thumb: 'b.webp', path_full: null, alt: null, sort_order: 0 }] },
  });
  const r = await searchCatalog(db, 't1', f(''), cats, []);
  assert.deepEqual(r.products.map((p) => p.id), ['b', 'a']);
  assert.equal(r.products[0]!.images?.[0]?.path_thumb, 'b.webp');
  assert.deepEqual(r.products[1]!.images, []);
  assert.equal(r.total, 2);
});

test('searchCatalog: error de la función SQL = lista vacía, no rompe la página', async () => {
  const { db } = fakeDb({ rpc: () => ({ error: { message: 'boom' } }) });
  const orig = console.error; console.error = () => {};
  try {
    const r = await searchCatalog(db, 't1', f('q=x'), cats, []);
    assert.deepEqual(r.products, []);
  } finally { console.error = orig; }
});
