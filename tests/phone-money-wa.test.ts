import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizePhone } from '../src/lib/phone.ts';
import { discounted, toNumber, formatUsd } from '../src/lib/money.ts';
import { buildOrderMessage, buildWhatsAppUrl } from '../src/lib/wa.ts';

test('teléfono venezolano con 0 inicial → código de país', () => {
  assert.deepEqual(normalizePhone('0412-555 1234'), { ok: true, digits: '584125551234' });
  assert.deepEqual(normalizePhone('+58 412 555 1234'), { ok: true, digits: '584125551234' });
  assert.deepEqual(normalizePhone('0058 412 555 1234'), { ok: true, digits: '584125551234' });
});

test('teléfono: límites 7–15 dígitos', () => {
  assert.deepEqual(normalizePhone(''), { ok: false, reason: 'empty' });
  assert.deepEqual(normalizePhone('abc'), { ok: false, reason: 'empty' });
  assert.deepEqual(normalizePhone('12345'), { ok: false, reason: 'too_short' });
  assert.equal(normalizePhone('1234567').ok, true);
  assert.equal(normalizePhone('123456789012345').ok, true);
  assert.deepEqual(normalizePhone('1234567890123456'), { ok: false, reason: 'too_long' });
});

test('dinero', () => {
  assert.equal(toNumber('12.50'), 12.5);
  assert.equal(toNumber(null), 0);
  assert.equal(toNumber('x'), 0);
  assert.equal(discounted(100, 15), 85);
  assert.equal(discounted('19.99', 10), 17.99);
  assert.equal(discounted(50, 150), 0);
  assert.match(formatUsd(12.5), /12,50/);
});

test('mensaje de WhatsApp contiene código, líneas y total', () => {
  const msg = buildOrderMessage({
    storeName: 'Tienda', code: 'AB12', customerName: 'Ana',
    lines: [{ name: 'Camisa', qty: 2, priceUsd: 10, options: ['Talla: M'] }],
    totalUsd: 20, notes: 'Entregar en la tarde',
  });
  assert.match(msg, /AB12/);
  assert.match(msg, /2 x Camisa \(Talla: M\)/);
  assert.match(msg, /Total: .*20,00/);
  assert.match(msg, /Entregar en la tarde/);
});

test('mensaje largo se recorta sin pasar el límite de URL', () => {
  const lines = Array.from({ length: 80 }, (_, i) => ({ name: `Producto número ${i} con nombre largo`, qty: 1, priceUsd: 5 }));
  const msg = buildOrderMessage({ storeName: 'T', code: 'ZZ99', customerName: 'Luis', lines, totalUsd: 400 });
  assert.ok(encodeURIComponent(msg).length <= 1800);
  assert.match(msg, /producto\(s\) más/);
});

test('URL de WhatsApp válida y rechaza teléfonos malos', () => {
  assert.equal(buildWhatsAppUrl('584125551234', 'hola mundo'), 'https://wa.me/584125551234?text=hola%20mundo');
  assert.throws(() => buildWhatsAppUrl('12', 'x'));
  assert.throws(() => buildWhatsAppUrl('58412abc', 'x'));
});
