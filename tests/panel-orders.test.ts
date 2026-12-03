import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STATUS_ORDER, canCancel, canMove, orderHref, parseOrderFilters, primaryAction, relativeTime, waLink, waMessage } from '../src/lib/panel/orders.ts';
import { changeStatus, getOrder, listOrders, orderCounts } from '../src/lib/panel/orders-data.ts';

// Cliente falso: registra cada llamada encadenada y responde lo que diga `answer`.
function fakeDb(answer: (table: string, ops: string[]) => any) {
  const log: Array<{ table: string; ops: string[] }> = [];
  const from = (table: string) => {
    const ops: string[] = [];
    const q: any = new Proxy({}, {
      get(_t, prop: string) {
        if (prop === 'then') return (res: (v: unknown) => void) => { log.push({ table, ops }); res(answer(table, ops)); };
        return (...args: unknown[]) => { ops.push(`${prop}(${args.map((a) => JSON.stringify(a)).join(',')})`); return q; };
      },
    });
    return q;
  };
  return { db: { from } as any, log };
}

test('transiciones: las mismas que la base de datos', () => {
  assert.ok(canMove('pending', 'confirmed') && canMove('pending', 'cancelled'));
  assert.ok(!canMove('pending', 'paid') && !canMove('completed', 'cancelled') && !canMove('cancelled', 'pending'));
  assert.equal(primaryAction('pending'), 'confirmed');
  assert.equal(primaryAction('confirmed'), 'paid');
  assert.equal(primaryAction('paid'), 'completed');
  assert.equal(primaryAction('completed'), null);
  assert.ok(canCancel('paid') && !canCancel('completed') && !canCancel('cancelled'));
});

test('filtros: por defecto "Por confirmar"; entradas raras se limpian', () => {
  assert.deepEqual(parseOrderFilters(new URLSearchParams('')), { status: 'pending', q: '', page: 1 });
  assert.equal(parseOrderFilters(new URLSearchParams('estado=paid')).status, 'paid');
  assert.equal(parseOrderFilters(new URLSearchParams('estado=hack')).status, 'pending');
  const f = parseOrderFilters(new URLSearchParams({ q: "ana),status.eq.paid,(x%_'", page: '-4' }));
  assert.ok(!/[(),%_']/.test(f.q), f.q);
  assert.equal(f.page, 1);
  assert.equal(parseOrderFilters(new URLSearchParams('page=99999')).page, 500);
  assert.equal(parseOrderFilters(new URLSearchParams({ q: 'x'.repeat(200) })).q.length, 40);
});

test('orderHref: enlaces limpios y reinicia la página', () => {
  const cur = parseOrderFilters(new URLSearchParams('estado=paid&q=ana&page=3'));
  assert.equal(orderHref('/p', { status: 'pending' }, cur), '/p?q=ana');
  assert.equal(orderHref('/p', { page: 4 }, cur), '/p?estado=paid&q=ana&page=4');
  assert.equal(orderHref('/p', { q: '' }, cur), '/p?estado=paid');
});

test('WhatsApp: mensaje según estado y teléfono venezolano normalizado', () => {
  const m = waMessage({ status: 'confirmed', name: 'Ana', code: 'AB12', total: 12.5, shop: 'Tienda' });
  assert.match(m, /Ana/); assert.match(m, /AB12/); assert.match(m, /\$12,50/); assert.match(m, /pagar/);
  assert.match(waMessage({ status: 'cancelled', name: 'A', code: 'X', total: 1, shop: 'T' }), /cancelado/);
  const url = waLink('0412-555 1234', 'hola mundo')!;
  assert.ok(url.startsWith('https://wa.me/584125551234?text='));
  assert.ok(url.includes('hola%20mundo'));
  assert.equal(waLink('abc', 'x'), null);
  assert.equal(waLink(null, 'x'), null);
});

test('relativeTime', () => {
  const now = Date.parse('2026-11-21T12:00:00Z');
  assert.equal(relativeTime('2026-11-21T11:59:40Z', now), 'ahora');
  assert.equal(relativeTime('2026-11-21T11:30:00Z', now), 'hace 30 min');
  assert.equal(relativeTime('2026-11-21T07:00:00Z', now), 'hace 5 h');
  assert.equal(relativeTime('2026-11-20T11:00:00Z', now), 'ayer');
  assert.equal(relativeTime('2026-11-11T12:00:00Z', now), 'hace 10 días');
});

test('listOrders: filtra por tienda y estado, busca y pagina', async () => {
  const { db, log } = fakeDb(() => ({ data: [{ public_code: 'A1' }], count: 41, error: null }));
  const r = await listOrders(db, 't1', { status: 'paid', q: 'ana 0412555', page: 3 });
  assert.equal(r.total, 41);
  const ops = log[0]!.ops.join(' ');
  assert.match(ops, /eq\("tenant_id","t1"\)/);
  assert.match(ops, /eq\("status","paid"\)/);
  assert.match(ops, /customer_phone\.ilike/);
  assert.match(ops, /range\(40,59\)/);
});

test('listOrders: un error no rompe la página', async () => {
  const { db } = fakeDb(() => ({ data: null, count: null, error: { message: 'x' } }));
  assert.deepEqual(await listOrders(db, 't1', { status: 'pending', q: '', page: 1 }), { rows: [], total: 0, failed: true });
});

test('orderCounts: una cuenta por estado', async () => {
  const { db, log } = fakeDb((_t, ops) => ({ count: ops.some((o) => o.includes('"pending"')) ? 7 : 2 }));
  const c = await orderCounts(db, 't1');
  assert.equal(c.pending, 7); assert.equal(c.cancelled, 2);
  assert.equal(log.length, STATUS_ORDER.length);
});

test('changeStatus: valida, protege contra cambios simultáneos y avisa', async () => {
  const none = fakeDb(() => ({ data: [], error: null }));
  assert.equal(await changeStatus(none.db, 't1', 'AB12', 'pending', 'paid'), 'invalid');
  assert.equal(await changeStatus(none.db, 't1', 'AB12', 'zzz', 'paid'), 'invalid');
  assert.equal(none.log.length, 0); // ni siquiera consulta si es inválido
  assert.equal(await changeStatus(none.db, 't1', 'AB12', 'pending', 'confirmed'), 'conflict');
  assert.match(none.log[0]!.ops.join(' '), /eq\("status","pending"\)/);
  assert.match(none.log[0]!.ops.join(' '), /eq\("tenant_id","t1"\)/);
  const ok = fakeDb(() => ({ data: [{ id: 'o1' }], error: null }));
  assert.equal(await changeStatus(ok.db, 't1', 'AB12', 'pending', 'confirmed'), 'ok');
  const bad = fakeDb(() => ({ data: null, error: { message: 'rls' } }));
  assert.equal(await changeStatus(bad.db, 't1', 'AB12', 'pending', 'confirmed'), 'denied');
});

test('getOrder: otro negocio o código inexistente = null', async () => {
  const { db } = fakeDb(() => ({ data: null }));
  assert.equal(await getOrder(db, 't1', 'NOPE'), null);
});
