import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCheckoutBody } from '../src/lib/checkout/validate.ts';
import { processCheckout, type CheckoutDeps } from '../src/lib/checkout/handler.ts';
import { buildSummaryUrl } from '../src/lib/wa.ts';

const P = '11111111-1111-4111-8111-111111111111';
const good = () => ({ tenant: 'demo', items: [{ product_id: P, quantity: 2, options: { Talla: 'M' } }], name: ' Ana  Pérez ', phone: '+58 412-555 1234', notes: 'tarde', payMethod: 'zelle', clientRequestId: P });
const SUMMARY = { order_number: 7, public_code: 'AB12CD', tenant_name: 'Demo', customer_name: 'Ana Pérez', items: [{ name: 'Camisa', quantity: 2, options: { Talla: 'M' }, line_total_usd: 20 }], total_usd: 20, show_bs: true, total_bs: 800, rate: 40, notes: null, whatsapp_number: '+58 414-000 1111' };

function deps(over: Partial<CheckoutDeps> = {}): CheckoutDeps & { created: Record<string, unknown>[] } {
  const created: Record<string, unknown>[] = [];
  return {
    created,
    origin: 'https://sitio.test', headerOrigin: 'https://sitio.test',
    findTenant: async () => ({ id: 't1', status: 'active' }),
    getSettings: async () => ({ whatsapp_number: '584140001111', content: { payments: { methods: ['zelle'] } } }),
    countRecent: async () => 0,
    createOrder: async (args) => { created.push(args); return { data: SUMMARY, error: null }; },
    ...over,
  };
}

test('validación: caso correcto limpia nombre y teléfono', () => {
  const r = parseCheckoutBody(good());
  assert.ok(r.ok);
  if (r.ok) {
    assert.equal(r.value.name, 'Ana Pérez');
    assert.equal(r.value.phone, '584125551234');
    assert.deepEqual(r.value.items[0], { product_id: P, quantity: 2, options: { Talla: 'M' } });
  }
});

test('validación: rechaza lo malo', () => {
  const bad = (patch: Record<string, unknown>) => parseCheckoutBody({ ...good(), ...patch });
  for (const body of [null, 'x', [], 5]) assert.equal(parseCheckoutBody(body).ok, false);
  assert.equal(bad({ website: 'http://spam' }).ok, false); // trampa de bots
  assert.equal(bad({ tenant: '../x' }).ok, false);
  assert.equal(bad({ items: [] }).ok, false);
  assert.equal(bad({ items: Array.from({ length: 51 }, () => ({ product_id: P, quantity: 1 })) }).ok, false);
  assert.equal(bad({ items: [{ product_id: 'x', quantity: 1 }] }).ok, false);
  assert.equal(bad({ items: [{ product_id: P, quantity: 0 }] }).ok, false);
  assert.equal(bad({ items: [{ product_id: P, quantity: 1.5 }] }).ok, false);
  assert.equal(bad({ items: [{ product_id: P, quantity: 1, options: { a: 1 } }] }).ok, false);
  assert.equal(bad({ items: [{ product_id: P, quantity: 1, options: [] }] }).ok, false);
  assert.equal(bad({ name: '   ' }).ok, false);
  const t = bad({ phone: '12345' });
  assert.ok(!t.ok && /7 y 15/.test(t.error));
  assert.equal(bad({ phone: '' }).ok, false); // el teléfono es obligatorio
  assert.equal(bad({ phone: '1'.repeat(16) }).ok, false);
});

test('flujo feliz: crea el pedido con los datos limpios y devuelve el enlace de WhatsApp', async () => {
  const d = deps();
  const r = await processCheckout(JSON.stringify(good()), d);
  assert.equal(r.status, 200);
  assert.equal(r.body.code, 'AB12CD');
  assert.match(String(r.body.url), /^https:\/\/wa\.me\/584140001111\?text=/);
  assert.match(decodeURIComponent(String(r.body.url)), /Pedido #7/);
  assert.match(decodeURIComponent(String(r.body.url)), /\/panel\/demo\/pedidos\/AB12CD/);
  const args = d.created[0]!;
  assert.equal(args.p_customer_phone, '584125551234');
  assert.equal(args.p_notes, 'Pago: Zelle\ntarde'); // forma de pago activa en la tienda
  assert.equal(args.p_client_request_id, P);
});

test('la forma de pago solo vale si la tienda la tiene activada', async () => {
  const d = deps();
  await processCheckout(JSON.stringify({ ...good(), payMethod: 'binance' }), d);
  assert.equal(d.created[0]!.p_notes, 'tarde');
});

test('origen distinto, cuerpo enorme y JSON roto', async () => {
  assert.equal((await processCheckout(JSON.stringify(good()), deps({ headerOrigin: 'https://malo.test' }))).status, 403);
  assert.equal((await processCheckout(JSON.stringify(good()), deps({ headerOrigin: null }))).status, 200); // sin cabecera Origin se acepta
  assert.equal((await processCheckout('x'.repeat(20001), deps())).status, 413);
  assert.equal((await processCheckout('{no', deps())).status, 400);
});

test('tienda inexistente, suspendida o sin WhatsApp', async () => {
  assert.equal((await processCheckout(JSON.stringify(good()), deps({ findTenant: async () => null }))).status, 404);
  assert.equal((await processCheckout(JSON.stringify(good()), deps({ findTenant: async () => ({ id: 't', status: 'suspended' }) }))).status, 404);
  assert.equal((await processCheckout(JSON.stringify(good()), deps({ getSettings: async () => ({ whatsapp_number: null, content: {} }) }))).status, 409);
});

test('anti-abuso: demasiados pedidos en la tienda o del mismo teléfono', async () => {
  const calls: Array<[number, string | undefined]> = [];
  const byShop = deps({ countRecent: async (_t, m, phone) => { calls.push([m, phone]); return phone ? 0 : 30; } });
  assert.equal((await processCheckout(JSON.stringify(good()), byShop)).status, 429);
  const byPhone = deps({ countRecent: async (_t, _m, phone) => (phone ? 5 : 0) });
  const r = await processCheckout(JSON.stringify(good()), byPhone);
  assert.equal(r.status, 429);
  assert.equal(byPhone.created.length, 0); // no se creó nada
});

test('errores de la función SQL se traducen a mensajes para el cliente', async () => {
  const mk = (message: string) => deps({ createOrder: async () => ({ data: null, error: { message } }) });
  const r1 = await processCheckout(JSON.stringify(good()), mk('P0001: STOCK_INSUFICIENTE'));
  assert.equal(r1.status, 400);
  assert.match(String(r1.body.error), /stock/i);
  const r2 = await processCheckout(JSON.stringify(good()), mk('OPCION_INVALIDA'));
  assert.match(String(r2.body.error), /opción/i);
  const orig = console.error; console.error = () => {};
  try {
    const r3 = await processCheckout(JSON.stringify(good()), mk('connection reset'));
    assert.equal(r3.status, 500);
    assert.ok(!/connection/.test(String(r3.body.error))); // no se filtra el error interno
  } finally { console.error = orig; }
});

test('WhatsApp de la tienda mal configurado no rompe: 409 claro', async () => {
  const orig = console.error; console.error = () => {};
  try {
    const d = deps({ createOrder: async () => ({ data: { ...SUMMARY, whatsapp_number: 'abc' }, error: null }) });
    assert.equal((await processCheckout(JSON.stringify(good()), d)).status, 409);
  } finally { console.error = orig; }
});

test('buildSummaryUrl: número con símbolos se limpia y el texto va codificado', () => {
  const url = buildSummaryUrl(SUMMARY);
  assert.ok(url.startsWith('https://wa.me/584140001111?text='));
  const text = decodeURIComponent(url.split('text=')[1]!);
  assert.match(text, /\*Pedido #7\* \(AB12CD\)/);
  assert.match(text, /• 2 x Camisa \(Talla: M\) — \$20,00/);
  assert.match(text, /≈ Bs\. 800,00 \(tasa 40\)/);
});
