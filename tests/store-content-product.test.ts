import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseStoreContent } from '../src/lib/store/content.ts';
import { targetHref, cleanTarget } from '../src/lib/catalog/targets.ts';
import { offerOf, needsChoices, stockState, storageUrl } from '../src/lib/catalog/product.ts';
import { formatUsd, formatBs } from '../src/lib/money.ts';

test('contenido vacío o corrupto: valores seguros', () => {
  for (const raw of [null, undefined, 'x', 42, [], {}]) {
    const c = parseStoreContent(raw, 'Mi Tienda');
    assert.equal(c.hero, null);
    assert.equal(c.announcement, '');
    assert.equal(c.brand.showName, true);
    assert.deepEqual(c.footer.socials, []);
    assert.deepEqual(c.filters.hiddenGroups, []);
  }
});

test('hero: toma la primera diapositiva de la sección hero y limpia botones', () => {
  const c = parseStoreContent({
    sections: [
      { type: 'products', props: {} },
      { type: 'hero', props: { slides: [{ eyebrow: 'Nuevo', title: 'Hola', subtitle: 'Sub', imageUrl: 'https://x.co/a.webp', imageMobileUrl: 'http://inseguro/a.webp',
        buttons: [{ label: 'Ver todo', target: 'cat:ropa' }, { label: 'Otro', target: 'javascript:alert(1)' }, { label: '', target: 'catalog' }, { label: 'Tercero', target: 'catalog' }] }] } },
    ],
  }, 'T');
  assert.equal(c.hero?.title, 'Hola');
  assert.equal(c.hero?.imageUrl, 'https://x.co/a.webp');
  assert.equal(c.hero?.imageMobileUrl, null); // http no se acepta
  // Máximo 2 botones; un destino inválido (javascript:) se neutraliza a "catalog"
  assert.deepEqual(c.hero?.buttons.map((b) => [b.label, b.target, b.style]), [['Ver todo', 'cat:ropa', 'primary'], ['Otro', 'catalog', 'subtle']]);
});

test('hero antiguo con un solo botón (ctaLabel/ctaTarget) y sin slides', () => {
  const c = parseStoreContent({ sections: [{ type: 'hero', props: { title: 'Solo', ctaLabel: 'Entrar', ctaTarget: 'show:best:30' } }] }, 'T');
  assert.equal(c.hero?.title, 'Solo');
  assert.deepEqual(c.hero?.buttons, [{ label: 'Entrar', target: 'show:best:30', style: 'primary' }]);
});

test('hero desactivado no se muestra; título por defecto = nombre del negocio', () => {
  assert.equal(parseStoreContent({ sections: [{ type: 'hero', enabled: false, props: {} }] }, 'T').hero, null);
  assert.equal(parseStoreContent({ sections: [{ type: 'hero', props: {} }] }, 'La Tienda').hero?.title, 'La Tienda');
});

test('marca, anuncio y pie', () => {
  const c = parseStoreContent({
    brand: { logoUrl: 'https://x.co/l.svg', logoMode: 'logo' },
    announcement: { text: '  Envíos gratis  ' },
    footer: { about: 'Somos', instagram: 'https://instagram.com/x', facebook: 'ftp://no', showWhatsapp: false },
  }, 'T');
  assert.equal(c.brand.showName, false);
  assert.equal(c.announcement, 'Envíos gratis');
  assert.deepEqual(c.footer.socials, [{ label: 'Instagram', url: 'https://instagram.com/x' }]);
  assert.equal(c.footer.showWhatsapp, false);
  assert.equal(parseStoreContent({ announcement: { enabled: false, text: 'x' } }, 'T').announcement, '');
  assert.equal(parseStoreContent({ brand: { logoMode: 'logo' } }, 'T').brand.showName, true); // sin logo siempre hay nombre
});

test('destinos de botones → URLs de la tienda', () => {
  const ctx = { slug: 'demo' };
  assert.equal(targetHref(ctx, 'catalog'), '/t/demo/catalogo');
  assert.equal(targetHref(ctx, 'cat:ropa'), '/t/demo/catalogo?cat=ropa');
  assert.equal(targetHref(ctx, 'col:verano'), '/t/demo/catalogo?col=verano');
  assert.equal(targetHref(ctx, 'p:camisa-azul'), '/t/demo/producto/camisa-azul');
  assert.equal(targetHref(ctx, 'show:featured'), '/t/demo/catalogo?show=featured');
  assert.equal(targetHref(ctx, 'show:best:30'), '/t/demo/catalogo?period=30&show=best');
  assert.equal(targetHref(ctx, 'featured'), '/t/demo/catalogo?show=featured');
  assert.equal(targetHref(ctx, '"><script>'), '/t/demo/catalogo');
  assert.equal(cleanTarget('show:best:5'), 'catalog');
});

test('producto: oferta, opciones, stock, imagen', () => {
  assert.equal(offerOf({ regular_price_usd: null, offer_percent: null, offer_ends_at: null }), null);
  assert.deepEqual(offerOf({ regular_price_usd: '20.00', offer_percent: '15', offer_ends_at: null }), { regular: 20, percent: 15, endsAt: null });
  assert.equal(needsChoices(null), false);
  assert.equal(needsChoices({ fields: [{ name: 'Nota', kind: 'text' }] }), false);
  assert.equal(needsChoices({ fields: [{ name: 'Talla', kind: 'select', options: ['S'] }] }), true);
  assert.equal(stockState(null), 'ok');
  assert.equal(stockState(0), 'out');
  assert.equal(stockState(3), 'low');
  assert.equal(stockState(50), 'ok');
  assert.equal(storageUrl('https://p.supabase.co', 'a/b.webp'), 'https://p.supabase.co/storage/v1/object/public/product-images/a/b.webp');
  assert.equal(storageUrl('https://p.supabase.co/', 'a.webp'), 'https://p.supabase.co/storage/v1/object/public/product-images/a.webp');
  assert.equal(storageUrl(undefined, 'a.webp'), null);
  assert.equal(storageUrl('https://p', null), null);
  assert.equal(storageUrl('https://p', 'https://cdn/x.webp'), 'https://cdn/x.webp');
});

test('formato de moneda', () => {
  assert.equal(formatUsd(12.5), '$12,50');
  assert.equal(formatUsd('1234.5'), '$1.234,50');
  assert.equal(formatBs(1234.5), 'Bs. 1.234,50');
  assert.equal(formatUsd(null), '$0,00');
});
