import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { breadcrumbLd, jsonLd, organizationLd, robotsTxt, sitemapXml } from '../src/lib/seo.ts';
import { PUBLIC_CACHE, isCacheablePage } from '../src/lib/store/cache.ts';
import { MAX_BATCH, applyStockBatch, parseStockBatch } from '../src/lib/panel/stock-batch.ts';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const C = '33333333-3333-4333-8333-333333333333';

// ───── SEO ─────
test('jsonLd no puede cerrar la etiqueta <script> ni romper por separadores de línea', () => {
  const s = jsonLd({ name: '</script><script>alert(1)</script>', x: 'a b' });
  assert.ok(!s.includes('</script>'));
  assert.ok(!s.includes('<'));
  assert.ok(!s.includes(' '));
  assert.equal(JSON.parse(s).name, '</script><script>alert(1)</script>');
});

test('breadcrumbLd numera desde 1 y conserva el orden', () => {
  const b = breadcrumbLd([{ name: 'Inicio', url: 'https://x/' }, { name: 'Catálogo', url: 'https://x/c' }]);
  assert.equal(b['@type'], 'BreadcrumbList');
  assert.deepEqual(b.itemListElement.map((i) => i.position), [1, 2]);
  assert.equal(b.itemListElement[1]!.item, 'https://x/c');
});

test('organizationLd: solo redes https y teléfono válido', () => {
  const o = organizationLd({ name: 'Tienda', url: 'https://x/t/a', sameAs: ['https://instagram.com/a', 'javascript:alert(1)', 'http://inseguro.com'], phone: '584121234567' });
  assert.deepEqual(o.sameAs, ['https://instagram.com/a']);
  assert.equal(o.telephone, '+584121234567');
  const sin = organizationLd({ name: 'T', url: 'https://x', phone: 'abc' });
  assert.ok(!('telephone' in sin) && !('sameAs' in sin));
});

test('sitemap: escapa XML, formatea fechas y descarta fechas inválidas', () => {
  const x = sitemapXml([{ loc: 'https://x/p?a=1&b=2', lastmod: '2026-11-02T10:00:00Z' }, { loc: 'https://x/q', lastmod: 'no-es-fecha' }, { loc: 'https://x/r' }]);
  assert.ok(x.startsWith('<?xml'));
  assert.ok(x.includes('<loc>https://x/p?a=1&amp;b=2</loc><lastmod>2026-11-02</lastmod>'));
  assert.equal((x.match(/<lastmod>/g) ?? []).length, 1);
  assert.equal((x.match(/<url>/g) ?? []).length, 3);
});

test('sitemap: tope de 50 000 direcciones', () => {
  const urls = Array.from({ length: 50_005 }, (_, i) => ({ loc: `https://x/${i}` }));
  assert.equal((sitemapXml(urls).match(/<url>/g) ?? []).length, 50_000);
});

test('robots.txt bloquea panel, APIs, login, carrito y pedidos', () => {
  const r = robotsTxt(['https://x/t/a/sitemap.xml']);
  for (const d of ['/panel/', '/api/', '/login', '/t/*/carrito', '/t/*/pedido/']) assert.ok(r.includes(`Disallow: ${d}`), d);
  assert.ok(r.includes('Sitemap: https://x/t/a/sitemap.xml'));
  assert.ok(!r.includes('Disallow: /\n'), 'no bloquea la tienda entera');
});

// ───── Caché de la tienda ─────
test('solo inicio, catálogo y producto se comparten en caché', () => {
  for (const ok of ['/', '/catalogo', '/producto/camisa-azul']) assert.equal(isCacheablePage(ok), true, ok);
  for (const no of ['/carrito', '/pedido/AB12', '/producto', '/producto/a/b', '/sitemap.xml', '/catalogo/x', '/api/cart-items']) assert.equal(isCacheablePage(no), false, no);
  assert.match(PUBLIC_CACHE, /^public,/);
  assert.match(PUBLIC_CACHE, /s-maxage=\d+/);
});

// ───── CSS: la tienda no carga el CSS del panel ─────
test('store.css no importa panel.css; main.css (panel/login) sí', () => {
  const store = readFileSync('src/styles/store.css', 'utf8');
  const main = readFileSync('src/styles/main.css', 'utf8');
  assert.ok(!store.includes('panel.css'));
  assert.ok(store.includes('assistant.css') && store.includes('product.css') && store.includes('cart.css'));
  assert.ok(main.includes('./store.css') && main.includes('./components/panel.css'));
  assert.ok(readFileSync('src/layouts/StoreLayout.astro', 'utf8').includes("styles/store.css"));
  for (const l of ['PanelLayout', 'BareLayout']) assert.ok(readFileSync(`src/layouts/${l}.astro`, 'utf8').includes("styles/main.css"), l);
});

test('ninguna hoja de la tienda usa clases definidas SOLO en el panel', () => {
  // Las pantallas de tienda no deben depender de panel.css: se buscan clases que solo existan allí.
  const css = (f: string) => readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const classes = (t: string) => new Set([...t.matchAll(/\.([a-zA-Z_][\w-]*)/g)].map((m) => m[1]!));
  const dir = 'src/styles/components';
  const panelOnly = new Set(classes(css(`${dir}/panel.css`)));
  for (const f of readdirSync(dir).filter((x) => x !== 'panel.css')) for (const c of classes(css(`${dir}/${f}`))) panelOnly.delete(c);
  const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${d}/${e.name}`) : [`${d}/${e.name}`]));
  const storeFiles = [...walk('src/pages/t'), ...walk('src/components/store'), 'src/layouts/StoreLayout.astro'];
  const used = new Set<string>();
  for (const f of storeFiles) for (const m of readFileSync(f, 'utf8').matchAll(/class(?::list)?=(?:"([^"]*)"|\{([^}]*)\})/g)) {
    // En class:list={[...]} solo cuentan los textos entre comillas (lo demás son variables)
    const literal = (m[1] ?? '') + ' ' + [...(m[2] ?? '').matchAll(/'([^']*)'/g)].map((q) => q[1]).join(' ');
    for (const c of literal.match(/[a-zA-Z_][\w-]*/g) ?? []) used.add(c);
  }
  const leaked = [...used].filter((c) => panelOnly.has(c));
  assert.deepEqual(leaked, [], `la tienda usa clases que solo están en panel.css: ${leaked.join(', ')}`);
});

// ───── Lote de existencias ─────
test('parseStockBatch: forma, tope, uuid y repetidos', () => {
  assert.equal(parseStockBatch(null), null);
  assert.equal(parseStockBatch({ tenant: 'a', changes: [] }), null);
  assert.equal(parseStockBatch({ tenant: 'a', changes: [{ id: 'no-uuid', stock: '1' }] }), null);
  assert.equal(parseStockBatch({ tenant: 'a', changes: [{ id: A, stock: { x: 1 } }] }), null);
  assert.equal(parseStockBatch({ tenant: 5, changes: [{ id: A, stock: '1' }] }), null);
  assert.equal(parseStockBatch({ tenant: 'a', changes: Array.from({ length: MAX_BATCH + 1 }, () => ({ id: A, stock: '1' })) }), null);
  const ok = parseStockBatch({ tenant: 'a', changes: [{ id: A, stock: ' 3 ' }, { id: B, stock: 7 }, { id: A, stock: '9' }] });
  assert.deepEqual(ok, { tenant: 'a', changes: [{ id: A, stock: '9' }, { id: B, stock: '7' }] });
});

test('applyStockBatch: devuelve un resultado por producto, en el mismo orden', async () => {
  const seen: string[] = [];
  const r = await applyStockBatch(
    [{ id: A, stock: '1' }, { id: B, stock: 'x' }, { id: C, stock: '5' }],
    async (id, s) => { seen.push(id); return /^\d+$/.test(String(s)) ? { ok: true as const, stock: Number(s) } : { ok: false as const, error: 'invalido' }; },
  );
  assert.deepEqual(r.map((x) => x.id), [A, B, C]);
  assert.deepEqual(r.map((x) => x.ok), [true, false, true]);
  assert.equal(r[1]!.error, 'invalido');
  assert.equal(seen.length, 3);
});

test('applyStockBatch: "sin permiso" corta el resto; nunca más de 5 a la vez', async () => {
  const many = Array.from({ length: 30 }, (_, i) => ({ id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`, stock: '1' }));
  let calls = 0;
  const denied = await applyStockBatch(many, async () => { calls++; await new Promise((r) => setTimeout(r, 1)); return { ok: false as const, error: 'permiso' }; });
  assert.ok(denied.every((x) => !x.ok && x.error === 'permiso'));
  assert.ok(calls <= 5, `solo las primeras peticiones simultáneas llegan al servidor (${calls})`);

  let live = 0, peak = 0;
  const ok = await applyStockBatch(many, async (_id, s) => { live++; peak = Math.max(peak, live); await new Promise((r) => setTimeout(r, 2)); live--; return { ok: true as const, stock: Number(s) }; });
  assert.ok(ok.every((x) => x.ok));
  assert.ok(peak <= 5, `concurrencia máxima ${peak}`);
});

test('el endpoint exige mismo origen, rol y usa el lote (revisión de código)', () => {
  const src = readFileSync('src/pages/api/panel/stock-batch.ts', 'utf8');
  assert.ok(src.includes('sameOrigin(request)') && src.includes("requireRole(context, batch.tenant, ['superadmin', 'admin', 'staff'])"));
  assert.ok(src.indexOf('parseStockBatch(body)') < src.indexOf('await requireRole('), 'valida la forma antes de consultar la base');
});

test('middleware: sesión y negocio del panel se piden a la vez', () => {
  const src = readFileSync('src/middleware.ts', 'utf8');
  assert.match(src, /Promise\.all\(\[\s*db\.auth\.getUser\(\),\s*db\.from\('tenants'\)/);
  assert.ok(src.indexOf('isCacheablePage(route.rest)') > src.indexOf("area === 'panel'"), 'la caché pública solo aplica a la tienda');
});
