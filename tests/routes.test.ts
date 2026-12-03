import { test } from 'node:test';
import assert from 'node:assert/strict';
import { route } from '../src/lib/routes.ts';
import { parseTenantPath, isValidSlug } from '../src/lib/tenant.ts';

const ctx = { slug: 'mi-tienda' };

test('rutas de tienda con prefijo /t/<slug>', () => {
  assert.equal(route(ctx, 'home'), '/t/mi-tienda');
  assert.equal(route(ctx, 'catalog'), '/t/mi-tienda/catalogo');
  assert.equal(route(ctx, 'product', { slug: 'camisa-azul' }), '/t/mi-tienda/producto/camisa-azul');
  assert.equal(route(ctx, 'collection', { slug: 'verano' }), '/t/mi-tienda/coleccion/verano');
  assert.equal(route(ctx, 'order', { code: 'AB12' }), '/t/mi-tienda/pedido/AB12');
});

test('rutas de panel', () => {
  assert.equal(route(ctx, 'panelHome'), '/panel/mi-tienda');
  assert.equal(route(ctx, 'panelProducts'), '/panel/mi-tienda/productos');
});

test('dominio propio: la tienda va sin prefijo, el panel no cambia', () => {
  const own = { slug: 'mi-tienda', ownDomain: true };
  assert.equal(route(own, 'home'), '/');
  assert.equal(route(own, 'catalog'), '/catalogo');
  assert.equal(route(own, 'panelOrders'), '/panel/mi-tienda/pedidos');
});

test('query: ordenada, sin vacíos y codificada', () => {
  assert.equal(route(ctx, 'catalog', undefined, { q: 'a b', cat: 'ropa', page: 2, x: '', y: null, z: undefined }), '/t/mi-tienda/catalogo?cat=ropa&page=2&q=a+b');
  assert.equal(route(ctx, 'catalog', undefined, {}), '/t/mi-tienda/catalogo');
});

test('rechaza slugs y segmentos peligrosos', () => {
  assert.throws(() => route({ slug: '../x' }, 'home'));
  assert.throws(() => route({ slug: 'A_B' }, 'home'));
  assert.throws(() => route(ctx, 'product', { slug: 'a/b' }));
  assert.throws(() => route(ctx, 'product', { slug: '' }));
});

test('parseTenantPath', () => {
  assert.deepEqual(parseTenantPath('/t/mi-tienda/producto/x'), { area: 'store', slug: 'mi-tienda', rest: '/producto/x' });
  assert.deepEqual(parseTenantPath('/panel/mi-tienda'), { area: 'panel', slug: 'mi-tienda', rest: '/' });
  assert.equal(parseTenantPath('/otra/cosa'), null);
  assert.equal(parseTenantPath('/t/Mala_Slug'), null);
  assert.equal(isValidSlug('a'), true);
  assert.equal(isValidSlug('-a'), false);
});
