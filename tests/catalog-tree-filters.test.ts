import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTree, expandSelection, withCounts, breadcrumb, findBySlug } from '../src/lib/catalog/category-tree.ts';
import { parseFilters, filtersHref, activeChips, activeCount, SORTS } from '../src/lib/catalog/filters.ts';
import { cleanFilterConfig, applyFilterConfig } from '../src/lib/catalog/filter-config.ts';
import { pageWindow, totalPages } from '../src/lib/catalog/pagination.ts';
import type { Category } from '../src/lib/catalog/types.ts';

const cat = (id: string, slug: string, parent_id: string | null = null): Category => ({ id, slug, name: slug.toUpperCase(), is_active: true, parent_id });
const CATS = [cat('1', 'ropa'), cat('2', 'camisas', '1'), cat('3', 'pantalones', '1'), cat('4', 'calzado'), cat('5', 'huerfana', '99')];

test('árbol: 2 niveles y huérfanas pasan a primer nivel', () => {
  const tree = buildTree(CATS);
  assert.deepEqual(tree.map((n) => n.slug), ['ropa', 'calzado', 'huerfana']);
  assert.deepEqual(tree[0]!.children.map((n) => n.slug), ['camisas', 'pantalones']);
});

test('árbol: sin parent_id (migración pendiente) todo es de primer nivel', () => {
  const flat = CATS.slice(0, 4).map(({ parent_id, ...c }) => c as Category);
  assert.equal(buildTree(flat).length, 4);
});

test('árbol: un tercer nivel no se anida (se trata como primer nivel)', () => {
  const tree = buildTree([cat('1', 'a'), cat('2', 'b', '1'), cat('3', 'c', '2')]);
  assert.deepEqual(tree.map((n) => n.slug), ['a', 'c']);
});

test('elegir un padre incluye a sus hijas; elegir una hija solo a ella', () => {
  const tree = buildTree(CATS);
  assert.deepEqual(expandSelection(tree, ['ropa']).sort(), ['1', '2', '3']);
  assert.deepEqual(expandSelection(tree, ['camisas']), ['2']);
  assert.deepEqual(expandSelection(tree, ['ropa', 'calzado']).sort(), ['1', '2', '3', '4']);
  assert.deepEqual(expandSelection(tree, ['no-existe']), []);
});

test('conteos: el padre suma los de sus hijas', () => {
  const counted = withCounts(buildTree(CATS), [{ id: '1', count: 2 }, { id: '2', count: 5 }, { id: '3', count: 1 }, { id: '4', count: 7 }]);
  assert.equal(counted[0]!.count, 8);
  assert.equal(counted[0]!.children[0]!.count, 5);
  assert.equal(counted[1]!.count, 7);
});

test('migas: [padre, hija]', () => {
  const tree = buildTree(CATS);
  assert.deepEqual(breadcrumb(tree, 'camisas').map((n) => n.slug), ['ropa', 'camisas']);
  assert.deepEqual(breadcrumb(tree, 'ropa').map((n) => n.slug), ['ropa']);
  assert.deepEqual(breadcrumb(tree, 'x'), []);
  assert.equal(findBySlug(tree, 'x'), null);
});

test('parseFilters limpia y limita lo que llega por URL', () => {
  const f = parseFilters(new URLSearchParams('q=%20hola%20%20mundo%0A&cat=ropa&cat=MAL%20SLUG&cat=ropa&min=50&max=10&stock=1&sort=hack&page=-3&show=featured&show=zzz&o.Talla=M&o.Talla=m&o.Color=Rojo'));
  assert.equal(f.q, 'hola mundo');
  assert.deepEqual(f.cats, ['ropa']);
  assert.equal(f.min, 10);
  assert.equal(f.max, 50);
  assert.equal(f.stock, true);
  assert.equal(f.sort, 'default');
  assert.equal(f.page, 1);
  assert.deepEqual(f.show, ['featured']);
  assert.deepEqual(f.options, { Talla: ['M'], Color: ['Rojo'] });
  assert.ok('price_asc' in SORTS);
});

test('filtersHref es estable y reversible', () => {
  const f = parseFilters(new URLSearchParams('o.Talla=M&sort=price_asc&cat=ropa&q=ab&min=5&page=3&stock=1'));
  const href = filtersHref('/t/x/catalogo', f);
  assert.equal(href, '/t/x/catalogo?q=ab&cat=ropa&min=5&stock=1&o.Talla=M&sort=price_asc&page=3');
  assert.deepEqual(parseFilters(new URL(href, 'http://x').searchParams), f);
  assert.equal(filtersHref('/c', parseFilters(new URLSearchParams())), '/c');
});

test('chips: quitar uno conserva el resto y vuelve a la página 1', () => {
  const f = parseFilters(new URLSearchParams('cat=ropa&cat=calzado&stock=1&o.Talla=M&page=4'));
  const chips = activeChips(f, (_k, slug) => slug);
  assert.equal(chips.length, 4);
  assert.equal(activeCount(f), 4);
  const quitarRopa = chips.find((c) => c.label === 'ropa')!;
  assert.equal(filtersHref('/c', quitarRopa.remove), '/c?cat=calzado&stock=1&o.Talla=M');
  const quitarTalla = chips.find((c) => c.label === 'Talla: M')!;
  assert.deepEqual(quitarTalla.remove.options, {});
});

test('config de filtros: oculta lo configurado pero mantiene lo elegido en la URL', () => {
  const cfg = cleanFilterConfig({ hiddenGroups: ['price', 'nope'], hiddenCats: ['calzado', 'BAD SLUG'], hiddenOptions: ['Color'] });
  assert.deepEqual(cfg.hiddenGroups, ['price']);
  assert.deepEqual(cfg.hiddenCats, ['calzado']);
  const data = { cats: [{ slug: 'ropa' }, { slug: 'calzado' }], cols: [], options: [{ name: 'Color', swatch: false, values: [] }, { name: 'Talla', swatch: false, values: [] }] };
  const v1 = applyFilterConfig(cfg, data, parseFilters(new URLSearchParams()));
  assert.deepEqual(v1.cats.map((c) => c.slug), ['ropa']);
  assert.deepEqual(v1.options.map((o) => o.name), ['Talla']);
  assert.equal(v1.price, false);
  const v2 = applyFilterConfig(cfg, data, parseFilters(new URLSearchParams('cat=calzado&o.Color=Rojo')));
  assert.deepEqual(v2.cats.map((c) => c.slug), ['ropa', 'calzado']);
  assert.deepEqual(v2.options.map((o) => o.name), ['Color', 'Talla']);
  const nada = applyFilterConfig({ hiddenGroups: ['cats', 'cols', 'show', 'price', 'stock'], hiddenOptions: ['Color', 'Talla'] }, data, parseFilters(new URLSearchParams()));
  assert.equal(nada.any, false);
});

test('paginación', () => {
  assert.deepEqual(pageWindow(1, 1), []);
  assert.deepEqual(pageWindow(1, 3), [1, 2, 3]);
  assert.deepEqual(pageWindow(10, 20), [1, '…', 9, 10, 11, '…', 20]);
  assert.deepEqual(pageWindow(2, 20), [1, 2, 3, '…', 20]);
  assert.equal(totalPages(0, 24), 1);
  assert.equal(totalPages(25, 24), 2);
});
