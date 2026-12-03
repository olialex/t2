import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanHome, HOME_SECTIONS } from '../src/lib/store/home.ts';
import { cleanLocations, MAX_LOCATIONS } from '../src/lib/store/locations.ts';
import { parseStoreContent } from '../src/lib/store/content.ts';
import { applyFilters, applyHome, applyLocations, parseFiltersForm, parseHomeForm, parseLocationsForm, readFilters, readHome, readLocations } from '../src/lib/panel/store-config.ts';
import { applyFilterConfig } from '../src/lib/catalog/filter-config.ts';

const form = (entries: Array<[string, string]>) => ({
  get: (k: string) => entries.find(([a]) => a === k)?.[1] ?? null,
  getAll: (k: string) => entries.filter(([a]) => a === k).map(([, v]) => v),
});

// ── Secciones de inicio ──
test('cleanHome: sin configuración se ven las 4 en el orden de siempre', () => {
  assert.deepEqual(cleanHome(undefined), { order: [...HOME_SECTIONS], hidden: [] });
  assert.deepEqual(cleanHome('basura'), { order: [...HOME_SECTIONS], hidden: [] });
});
test('cleanHome: ignora desconocidas y repetidas, y completa las que faltan', () => {
  const h = cleanHome({ order: ['how', 'hack', 'how', 'new'], hidden: ['featured', 'x', 'featured'] });
  assert.deepEqual(h.order, ['how', 'new', 'categories', 'featured']);
  assert.deepEqual(h.hidden, ['featured']);
});
test('parseHomeForm: ordena por posición, lo no marcado queda oculto', () => {
  const h = parseHomeForm(form([['show', 'new'], ['show', 'how'], ['pos_categories', '4'], ['pos_featured', '3'], ['pos_new', '1'], ['pos_how', '2']]));
  assert.deepEqual(h.order, ['new', 'how', 'featured', 'categories']);
  assert.deepEqual(h.hidden.sort(), ['categories', 'featured']);
});
test('parseHomeForm: posiciones repetidas o inválidas no rompen nada', () => {
  const h = parseHomeForm(form([['show', 'categories'], ['pos_categories', '1'], ['pos_featured', '1'], ['pos_new', 'abc'], ['pos_how', '-5']]));
  assert.equal(h.order.length, 4);
  assert.equal(new Set(h.order).size, 4);
});
test('applyHome conserva el resto de content y readHome lo recupera', () => {
  const c = applyHome({ announcement: { text: 'hola' }, sections: [1] }, cleanHome({ order: ['how'], hidden: ['new'] })) as Record<string, any>;
  assert.equal(c.announcement.text, 'hola'); assert.deepEqual(c.sections, [1]);
  assert.deepEqual(readHome(c).hidden, ['new']);
  assert.deepEqual(applyHome(null, cleanHome(null)).home.order, [...HOME_SECTIONS]);
});

// ── Ubicaciones ──
test('cleanLocations: exige nombre o dirección, limpia texto y solo acepta mapa https', () => {
  const l = cleanLocations([
    { name: '  Tienda <b>Centro</b> ', address: 'Av. 1', hours: 'L-S', mapUrl: 'https://maps.example/x' },
    { name: '', address: '' },
    { name: 'Sin mapa seguro', mapUrl: 'javascript:alert(1)' },
    { name: 'Http', mapUrl: 'http://inseguro.com' },
    null, 5,
  ]);
  assert.equal(l.length, 3);
  assert.ok(!l[0]!.name.includes('<'));
  assert.equal(l[0]!.mapUrl, 'https://maps.example/x');
  assert.equal(l[1]!.mapUrl, ''); assert.equal(l[2]!.mapUrl, '');
});
test('cleanLocations: tope de ubicaciones y de largo', () => {
  assert.equal(cleanLocations(Array.from({ length: 50 }, (_, i) => ({ name: `T${i}` }))).length, MAX_LOCATIONS);
  assert.equal(cleanLocations([{ name: 'x'.repeat(500) }])[0]!.name.length, 60);
  assert.deepEqual(cleanLocations('no'), []);
});
test('parseLocationsForm: filas vacías se descartan (así se borra una ubicación)', () => {
  const l = parseLocationsForm(form([['loc_name', 'A'], ['loc_address', 'x'], ['loc_hours', ''], ['loc_map', ''], ['loc_name', ''], ['loc_address', ''], ['loc_hours', ''], ['loc_map', '']]));
  assert.equal(l.length, 1); assert.equal(l[0]!.name, 'A');
  assert.deepEqual(readLocations(applyLocations({}, l)), l);
});
test('la tienda lee home y ubicaciones desde content', () => {
  const c = parseStoreContent({ home: { order: ['how'], hidden: ['new'] }, locations: [{ name: 'Sede' }] }, 'T');
  assert.equal(c.home.order[0], 'how'); assert.deepEqual(c.home.hidden, ['new']); assert.equal(c.locations[0]!.name, 'Sede');
  const vacio = parseStoreContent({}, 'T');
  assert.deepEqual(vacio.home.hidden, []); assert.deepEqual(vacio.locations, []);
});

// ── Filtros ──
test('parseFiltersForm: lo desmarcado queda oculto; lo marcado visible', () => {
  const cfg = parseFiltersForm(form([
    ['group', 'cats'], ['group', 'price'],
    ['cat_all', 'ropa'], ['cat_all', 'zapatos'], ['cat', 'ropa'],
    ['col_all', 'verano'],
    ['opt_all', 'Talla'], ['opt_all', 'Color'], ['opt', 'Talla'],
  ]));
  assert.deepEqual(cfg.hiddenGroups.sort(), ['cols', 'show', 'stock']);
  assert.deepEqual(cfg.hiddenCats, ['zapatos']);
  assert.deepEqual(cfg.hiddenCols, ['verano']);
  assert.deepEqual(cfg.hiddenOptions, ['Color']);
});
test('parseFiltersForm: valores raros se descartan (slug/nombre inválidos)', () => {
  const cfg = parseFiltersForm(form([['group', 'cats'], ['cat_all', 'Ropa Mala!'], ['cat_all', 'ok-1'], ['opt_all', '<script>'], ['group', 'inventado']]));
  assert.deepEqual(cfg.hiddenCats, ['ok-1']);
  assert.deepEqual(cfg.hiddenOptions, []);
  assert.ok(!cfg.hiddenGroups.includes('inventado'));
});
test('filtros guardados se aplican al catálogo y lo elegido en la URL sigue visible', () => {
  const cfg = parseFiltersForm(form([['group', 'cats'], ['cat_all', 'a'], ['cat_all', 'b'], ['cat', 'a']]));
  const content = applyFilters({ x: 1 }, cfg);
  assert.deepEqual(readFilters(content), cfg);
  const data = { cats: [{ slug: 'a' }, { slug: 'b' }], cols: [], options: [] };
  const f = { cats: [], cols: [], show: [], options: {}, stock: false, sort: 'default', q: '', min: null, max: null, page: 1 } as any;
  assert.deepEqual(applyFilterConfig(cfg, data, f).cats.map((c) => c.slug), ['a']);
  assert.deepEqual(applyFilterConfig(cfg, data, { ...f, cats: ['b'] }).cats.map((c) => c.slug), ['a', 'b']);
  assert.equal(applyFilterConfig(cfg, data, f).price, false);
});
