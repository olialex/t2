import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addItem, applyFresh, emptyCart, itemKey, keyOf, parseCart, removeItem, setQty, totals, MAX_QTY, MAX_ITEMS, optionsText, type CartItem } from '../src/lib/cart/cart.ts';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const base = (o: Partial<CartItem> = {}): Omit<CartItem, 'qty'> => ({ id: A, slug: 'camisa', name: 'Camisa', price: 10, image: null, options: {}, stock: null, ...o });

test('la misma combinación producto+opciones suma en una sola línea; opciones distintas, líneas distintas', () => {
  let s = addItem(emptyCart(), base({ options: { Talla: 'M', Color: 'Rojo' } })).state;
  s = addItem(s, base({ options: { Color: 'Rojo', Talla: 'M' } })).state; // otro orden, misma combinación
  s = addItem(s, base({ options: { Talla: 'L' } })).state;
  assert.equal(s.items.length, 2);
  assert.equal(s.items[0]!.qty, 2);
  assert.equal(itemKey(A, { b: '2', a: '1' }), `${A}|a=1&b=2`);
  assert.equal(itemKey(A, {}), A);
});

test('stock: no deja pasar del inventario y avisa que recortó', () => {
  let r = addItem(emptyCart(), base({ stock: 2 }), 5);
  assert.equal(r.state.items[0]!.qty, 2);
  assert.equal(r.capped, true);
  r = addItem(r.state, base({ stock: 2 }));
  assert.equal(r.state.items[0]!.qty, 2);
  assert.equal(r.added, 0);
  assert.equal(addItem(emptyCart(), base({ stock: 0 })).state.items.length, 0);
});

test('límites: cantidad máxima y número máximo de líneas', () => {
  let r = addItem(emptyCart(), base(), 500);
  assert.equal(r.state.items[0]!.qty, MAX_QTY);
  let s = emptyCart();
  for (let i = 0; i < MAX_ITEMS; i++) s = addItem(s, base({ options: { n: String(i) } })).state;
  assert.equal(s.items.length, MAX_ITEMS);
  r = addItem(s, base({ options: { n: 'extra' } }));
  assert.equal(r.full, true);
  assert.equal(r.state.items.length, MAX_ITEMS);
});

test('setQty / removeItem / totals (en centavos, sin errores de decimales)', () => {
  let s = addItem(emptyCart(), base({ price: 0.1 }), 3).state;
  s = addItem(s, base({ id: B, price: 19.99, name: 'Otro' }), 2).state;
  assert.deepEqual(totals(s), { count: 5, subtotal: 40.28 });
  s = setQty(s, keyOf(s.items[0]!), 1);
  assert.equal(s.items[0]!.qty, 1);
  s = setQty(s, keyOf(s.items[0]!), 0);
  assert.equal(s.items.length, 1);
  s = removeItem(s, B);
  assert.equal(s.items.length, 0);
});

test('parseCart tolera basura, otras versiones y manipulación', () => {
  assert.deepEqual(parseCart(null), emptyCart());
  assert.deepEqual(parseCart('no es json'), emptyCart());
  assert.deepEqual(parseCart('{"items":"x"}'), emptyCart());
  assert.deepEqual(parseCart('[1,2,3]'), emptyCart());
  const raw = JSON.stringify({ v: 1, items: [
    { id: A, slug: 'camisa', name: '  Camisa\n azul ', price: 10, qty: 2, options: { Talla: 'M', '': 'x' }, stock: 5, image: 'javascript:alert(1)' },
    { id: 'no-uuid', price: 1, qty: 1 },
    { id: B, price: -5, qty: 1 },
    { id: A, slug: 'camisa', name: 'dup', price: 10, qty: 1, options: { Talla: 'M' } }, // duplicado de la primera línea
    { id: B, price: 3, qty: 9999, stock: 4 },
  ] });
  const s = parseCart(raw);
  assert.equal(s.items.length, 2);
  assert.equal(s.items[0]!.name, 'Camisa azul');
  assert.deepEqual(s.items[0]!.options, { Talla: 'M' });
  assert.equal(s.items[0]!.image, null);
  assert.equal(s.items[1]!.qty, 4); // recortado al stock
});

test('applyFresh: actualiza precio, quita agotados/inexistentes y recorta cantidad', () => {
  let s = addItem(emptyCart(), base({ price: 10, name: 'Camisa' }), 3).state;
  s = addItem(s, base({ id: B, name: 'Pantalón', price: 20 }), 1).state;
  const C = '33333333-3333-4333-8333-333333333333';
  s = addItem(s, base({ id: C, name: 'Gorra', price: 5 }), 1).state;
  const r = applyFresh(s, [
    { id: A, slug: 'camisa', name: 'Camisa', priceUsd: 12, stock: 2, image: null },
    { id: B, slug: 'pantalon', name: 'Pantalón', priceUsd: 20, stock: 0, image: null },
  ]);
  assert.deepEqual(r.removed.sort(), ['Gorra', 'Pantalón']);
  assert.deepEqual(r.changed, ['Camisa']);
  assert.equal(r.state.items.length, 1);
  assert.equal(r.state.items[0]!.price, 12);
  assert.equal(r.state.items[0]!.qty, 2);
});

test('optionsText', () => assert.equal(optionsText({ Talla: 'M', Color: 'Rojo' }), 'Talla: M, Color: Rojo'));
