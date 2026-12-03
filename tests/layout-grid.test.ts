import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const walk = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));

test('la rejilla de página tiene 4 columnas en escritorio y 1 en móvil', () => {
  const css = readFileSync('src/styles/layout.css', 'utf8');
  assert.match(css, /\.page\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/); // móvil
  assert.match(css, /@media \(min-width: 1024px\)\s*\{[^}]*\.page\s*\{[^}]*repeat\(4,\s*minmax\(0,\s*1fr\)\)/s);
});

test('toda página de la tienda y todo el panel están dentro de la rejilla .page', () => {
  const store = walk('src/pages/t').filter((f) => f.endsWith('.astro'));
  assert.ok(store.length >= 5);
  for (const f of store) assert.match(readFileSync(f, 'utf8'), /class="container page /, `${f} debe usar .page`);
  assert.match(readFileSync('src/layouts/PanelLayout.astro', 'utf8'), /class="page panel__content"/);
  // las páginas del panel no pueden saltarse PanelLayout
  const panel = walk('src/pages/panel').filter((f) => f.endsWith('.astro'));
  for (const f of panel) {
    const s = readFileSync(f, 'utf8');
    if (/Astro\.redirect/.test(s) && !/<PanelLayout/.test(s)) continue; // redirecciones
    assert.match(s, /<PanelLayout/, `${f} debe usar PanelLayout`);
  }
});

test('cada pantalla define su distribución sobre 4 columnas', () => {
  for (const n of ['home', 'product', 'cart', 'footer', 'panel', 'card']) {
    const css = readFileSync(`src/styles/components/${n}.css`, 'utf8');
    assert.match(css, /repeat\(4, minmax\(0, 1fr\)\)/, `${n}.css debe usar 4 columnas en escritorio`);
  }
});
