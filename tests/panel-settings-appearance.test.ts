import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyHero, applyStyle, applyTexts, parseHeroForm, parseStyleForm, parseTextsForm, readHero, readTexts } from '../src/lib/panel/appearance.ts';
import { parseAssistantForm, parseBusinessForm, parsePaymentsForm, parseRate, phoneForInput } from '../src/lib/panel/settings.ts';
import { loadSettings, saveColumns, targetOptions, updateContent, updateTheme } from '../src/lib/panel/settings-data.ts';
import { brandContrast, cleanHex, parseStoreTheme, resolveBrand, themeStyle } from '../src/lib/store/theme.ts';
import { parseStoreContent } from '../src/lib/store/content.ts';
import { contrastRatio } from '../src/lib/contrast.ts';
import { navFor, roleMayOpen } from '../src/lib/panel/access.ts';

const form = (o: Record<string, unknown>) => ({ get: (k: string) => (k in o ? (Array.isArray(o[k]) ? (o[k] as unknown[])[0] : o[k]) : null), getAll: (k: string) => (Array.isArray(o[k]) ? (o[k] as unknown[]) : k in o ? [o[k]] : []) });

function fake(answer: (table: string, ops: string[]) => any) {
  const log: Array<{ table: string; ops: string[] }> = [];
  const from = (table: string) => {
    const ops: string[] = [];
    const q: any = new Proxy({}, { get(_t, p: string) { if (p === 'then') return (res: any) => { log.push({ table, ops }); res(answer(table, ops)); }; return (...a: unknown[]) => { ops.push(`${p}(${a.map((x) => JSON.stringify(x)).join(',')})`); return q; }; } });
    return q;
  };
  return { db: { from } as any, log };
}

test('acceso: el admin NO entra a Apariencia, el staff solo a pedidos/inventario', () => {
  assert.equal(roleMayOpen('admin', '/panel/demo/apariencia/estilo', 'demo'), false);
  assert.equal(roleMayOpen('admin', '/panel/demo/ajustes/negocio', 'demo'), true);
  assert.equal(roleMayOpen('superadmin', '/panel/demo/apariencia', 'demo'), true);
  assert.equal(roleMayOpen('staff', '/panel/demo/ajustes', 'demo'), false);
  assert.equal(roleMayOpen('staff', '/panel/demo/pedidos', 'demo'), true);
  const ids = (r: any) => navFor(r, 'demo').map((i) => i.id);
  assert.ok(ids('superadmin').includes('apariencia') && ids('superadmin').includes('ajustes'));
  assert.ok(!ids('admin').includes('apariencia') && ids('admin').includes('ajustes'));
  assert.ok(!ids('staff').includes('ajustes'));
});

test('color de marca: se respeta EXACTAMENTE; solo el texto de encima es automático', () => {
  assert.equal(cleanHex('ABC'), '#aabbcc');
  assert.equal(cleanHex(' #0E7065 '), '#0e7065');
  for (const bad of ['', 'red', '#12', '#gggggg', '#1234567', null, 5]) assert.equal(cleanHex(bad), null, String(bad));
  // aunque el color sea ilegible sobre el fondo claro, NO se toca
  for (const c of ['#ffee00', '#ffffff', '#000000', '#ff0000', '#00ff00', '#123456', '#abcdef', '#7777ff']) {
    const r = resolveBrand(c);
    assert.equal(r.brand, c, `marca ${c} intacta`);
    assert.ok(contrastRatio(r.onBrand, r.brand) >= 4.5, `texto sobre ${c}`);
    assert.equal(parseStoreTheme({ brand: c }).brand, c);
  }
  assert.equal(brandContrast('#ffee00').linkOk, false); // avisa, no corrige
  assert.equal(brandContrast('#0e7065').linkOk, true);
  assert.equal(brandContrast('#0e7065').textOk, true);
});

test('tema guardado: se valida al leer y el estilo no puede inyectar CSS', () => {
  assert.deepEqual(parseStoreTheme(null), { brand: null, onBrand: null, radius: 'soft', card: 'classic', ratio: '1:1' });
  assert.equal(themeStyle(parseStoreTheme(null)), undefined);
  const t = parseStoreTheme({ brand: '#14213d', radius: 'square', card: 'clean' });
  assert.equal(t.radius, 'square'); assert.equal(t.card, 'clean');
  assert.match(themeStyle(t)!, /^--color-brand:#[0-9a-f]{6};--color-on-brand:#[0-9a-f]{6}$/);
  const evil = parseStoreTheme({ brand: 'red;background:url(//x)', radius: '};x{', card: 'x' });
  assert.equal(evil.brand, null); assert.equal(themeStyle(evil), undefined);
  assert.equal(evil.radius, 'soft');
});

test('estilo: formulario → tema, conserva claves ajenas y guarda el color tal cual', () => {
  assert.deepEqual(parseStyleForm(form({ brand: 'zzz' })), { error: 'color' });
  const p = parseStyleForm(form({ brand: '#ffee00', radius: 'square', card: 'clean' })) as any;
  const saved = applyStyle({ preset: 'old', colors: { x: 1 }, brand: '#000000' }, p.values) as any;
  assert.equal(saved.preset, 'old'); assert.equal(saved.brand, '#ffee00');
  assert.equal(saved.card, 'clean');
  assert.equal(applyStyle(null, p.values).radius, 'square');
});

test('portada: limpia textos, https, botones y destinos', () => {
  assert.deepEqual(parseHeroForm(form({ enabled: 'on', title: '' })), { error: 'titulo' });
  assert.ok('values' in parseHeroForm(form({ title: '' }))); // oculta: no exige título
  const p = parseHeroForm(form({ enabled: 'on', title: '  Hola <b>mundo</b> ', subtitle: 'x'.repeat(300), imageUrl: 'http://inseguro.com/a.jpg', imageMobileUrl: 'https://ok.com/a.jpg', b0_label: 'Ver', b0_target: 'cat:ropa', b1_label: 'Otro', b1_target: 'hack;drop', b2_label: 'tercero' })) as any;
  assert.equal(p.values.title, 'Hola b mundo /b'.replace('b mundo /b', 'b mundo /b')); // los < > se quitan
  assert.ok(!/[<>]/.test(p.values.title));
  assert.equal(p.values.subtitle.length, 200);
  assert.equal(p.values.imageUrl, ''); assert.equal(p.values.imageMobileUrl, 'https://ok.com/a.jpg');
  assert.deepEqual(p.values.buttons.map((b: any) => b.target), ['cat:ropa', 'catalog']);
  assert.equal(p.values.buttons.length, 2);
});

test('portada: se escribe en el formato que la tienda ya lee (ida y vuelta)', () => {
  const v = (parseHeroForm(form({ enabled: 'on', title: 'Bienvenida', b0_label: 'Comprar', b0_target: 'col:verano' })) as any).values;
  const other = { id: 'x', type: 'products', enabled: true, props: { a: 1 } };
  const c1 = applyHero({ announcement: { text: 'hola' }, sections: [other] }, v) as any;
  assert.equal(c1.sections.length, 2); assert.equal(c1.sections[0].type, 'hero'); assert.deepEqual(c1.sections[1], other); assert.equal(c1.announcement.text, 'hola');
  const store = parseStoreContent(c1, 'Tienda');
  assert.equal(store.hero?.title, 'Bienvenida'); assert.equal(store.hero?.buttons[0]?.target, 'col:verano');
  assert.equal(readHero(c1).title, 'Bienvenida');
  // con varias diapositivas solo cambia la primera
  const multi = { sections: [{ type: 'hero', enabled: true, props: { slides: [{ title: 'A', extra: 1 }, { title: 'B' }], autoplay: true } }] };
  const c2 = applyHero(multi, v) as any;
  assert.equal(c2.sections[0].props.slides[0].title, 'Bienvenida'); assert.equal(c2.sections[0].props.slides[0].extra, 1);
  assert.equal(c2.sections[0].props.slides[1].title, 'B'); assert.equal(c2.sections[0].props.autoplay, true);
  // ocultar la portada
  const hidden = applyHero(c2, { ...v, enabled: false }) as any;
  assert.equal(hidden.sections[0].enabled, false); assert.equal(parseStoreContent(hidden, 'T').hero, null);
  // no se modifica el original
  assert.equal(multi.sections[0]!.props.slides[0]!.title, 'A');
});

test('textos: aviso, pie y redes (solo https, máx. 20)', () => {
  const urls = Array.from({ length: 30 }, (_, i) => `https://x.com/${i}`);
  const t = parseTextsForm(form({ announcement: ' Envíos ', about: 'Somos', show_whatsapp: 'on', soc_label: ['IG', '', 'Mal'], soc_url: ['https://instagram.com/a', 'https://b.com', 'javascript:alert(1)', ...urls] }));
  assert.equal(t.announcement, 'Envíos'); assert.equal(t.socials.length, 20); assert.equal(t.socials[0]!.label, 'IG');
  assert.ok(t.socials.every((s) => s.url.startsWith('https://')));
  const c = applyTexts({ footer: { keep: 1 }, hero: 5 }, t) as any;
  assert.equal(c.footer.keep, 1); assert.equal(c.hero, 5);
  const store = parseStoreContent(c, 'T');
  assert.equal(store.announcement, 'Envíos'); assert.equal(store.footer.socials.length, 20);
  assert.equal(parseStoreContent(applyTexts({}, { ...t, announcement: '' }), 'T').announcement, '');
  assert.equal(readTexts(c).about, 'Somos');
});

test('negocio: WhatsApp y tasa', () => {
  const ok = parseBusinessForm(form({ whatsapp: '0412-555 1234', show_bs: 'on', rate_mode: 'auto' })) as any;
  assert.deepEqual(ok.values, { whatsapp_number: '584125551234', show_bs: true, rate_mode: 'auto' });
  assert.equal((parseBusinessForm(form({ whatsapp: '+58 412 555 1234' })) as any).values.whatsapp_number, '584125551234');
  assert.deepEqual(parseBusinessForm(form({ whatsapp: '' })), { error: 'empty' });
  assert.deepEqual(parseBusinessForm(form({ whatsapp: '04125' })), { error: 'too_short' });
  assert.deepEqual(parseBusinessForm(form({ whatsapp: '1234567' })), { error: 'too_short' }); // 7 dígitos: válido para la base pero no sirve para WhatsApp
  assert.equal((parseBusinessForm(form({ whatsapp: '04125551234', show_bs: null })) as any).values.show_bs, false);
  assert.deepEqual(parseBusinessForm(form({ whatsapp: '04125551234', rate_mode: 'manual', manual_rate: '' })), { error: 'tasa' });
  assert.equal((parseBusinessForm(form({ whatsapp: '04125551234', rate_mode: 'manual', manual_rate: '1.234,567' })) as any).values.manual_rate, 1234.57);
  assert.equal(parseRate('54.50'), 54.5); assert.equal(parseRate('54,5'), 54.5);
  for (const bad of ['0', '-1', 'abc', '', '1e9']) assert.equal(parseRate(bad), null, bad);
  assert.equal(phoneForInput('584125551234'), '0412 555 1234');
  assert.equal(phoneForInput(null), '');
});

test('pagos y asistente', () => {
  const p = parsePaymentsForm(form({ methods: ['zelle', 'hack', 'cashea'], note: ' Cashea <b> ', show_cart: null }));
  assert.deepEqual(p.methods, ['cashea', 'zelle']); assert.equal(p.showCart, false); assert.ok(!/[<>]/.test(p.note));
  const a = parseAssistantForm(form({ ai_info: ' Abrimos de 9 a 5 \u0007', ai_share_sales: 'on' })) as any;
  assert.deepEqual(a.values, { ai_info: 'Abrimos de 9 a 5', ai_share_sales: true });
  assert.equal((parseAssistantForm(form({ ai_info: '  ' })) as any).values.ai_info, null);
  assert.deepEqual(parseAssistantForm(form({ ai_info: 'x'.repeat(1501) })), { error: 'info' });
});

test('guardado: siempre filtra por tienda y nunca finge éxito', async () => {
  const ok = fake(() => ({ data: [{ tenant_id: 't1' }], error: null }));
  assert.deepEqual(await saveColumns(ok.db, 't1', { show_bs: true }), { ok: true });
  assert.match(ok.log[0]!.ops.join(' '), /eq\("tenant_id","t1"\)/);
  assert.deepEqual(await saveColumns(fake(() => ({ data: [], error: null })).db, 't1', {}), { ok: false, error: 'guardar' }); // RLS: 0 filas
  assert.deepEqual(await saveColumns(fake(() => ({ data: null, error: { message: 'x' } })).db, 't1', {}), { ok: false, error: 'guardar' });
  const w = fake((_t, ops) => (ops[0]?.startsWith('select') ? { data: { content: { a: 1 } } } : { data: [{ tenant_id: 't1' }] }));
  assert.equal((await updateContent(w.db, 't1', (c) => ({ ...(c as object), b: 2 }))).ok, true);
  assert.match(w.log[1]!.ops.join(' '), /update\(\{"content":\{"a":1,"b":2\}\}\)/);
  const none = fake(() => ({ data: null, error: null }));
  assert.deepEqual(await updateTheme(none.db, 't1', (t) => t), { ok: false, error: 'guardar' }); // la tienda no tiene fila de ajustes
  assert.equal(none.log.length, 1); // no intentó escribir
  const bad = fake(() => ({ data: null, error: { message: 'boom' } }));
  assert.deepEqual(await loadSettings(bad.db, 't1'), { row: null, failed: true });
});

test('destinos de botones: fijos + categorías y colecciones de ESTA tienda', async () => {
  const db = fake((t) => ({ data: t === 'categories' ? [{ name: 'Ropa', slug: 'ropa' }] : [{ name: 'Verano', slug: 'verano' }] }));
  const o = await targetOptions(db.db, 't1');
  assert.ok(o.some((x) => x.value === 'cat:ropa') && o.some((x) => x.value === 'col:verano') && o[0]!.value === 'catalog');
  assert.ok(db.log.every((l) => /eq\("tenant_id","t1"\)/.test(l.ops.join(' '))));
  const failed = await targetOptions(fake(() => ({ data: null, error: { message: 'x' } })).db, 't1');
  assert.equal(failed.length, 4); // sigue funcionando con los fijos
});
