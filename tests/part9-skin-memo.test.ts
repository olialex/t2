import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { memo, clearMemo } from '../src/lib/store/memo.ts';
import { PUBLIC_CACHE } from '../src/lib/store/cache.ts';

test('memo: reusa el valor dentro del TTL y recalcula después', async () => {
  clearMemo();
  let n = 0; let t = 1000;
  const load = async () => ++n;
  assert.equal(await memo('a', 30, load, () => t), 1);
  t += 10; assert.equal(await memo('a', 30, load, () => t), 1);
  t += 30; assert.equal(await memo('a', 30, load, () => t), 2);
});

test('memo: dos pedidos a la vez comparten un solo cálculo', async () => {
  clearMemo();
  let n = 0;
  const load = () => new Promise<number>((r) => setTimeout(() => r(++n), 10));
  const [x, y] = await Promise.all([memo('b', 1000, load), memo('b', 1000, load)]);
  assert.equal(x, 1); assert.equal(y, 1); assert.equal(n, 1);
});

test('memo: los errores no se guardan', async () => {
  clearMemo();
  await assert.rejects(memo('c', 1000, async () => { throw new Error('x'); }));
  assert.equal(await memo('c', 1000, async () => 7), 7);
});

test('memo: claves distintas no se mezclan', async () => {
  clearMemo();
  assert.equal(await memo('t1', 1000, async () => 'uno'), 'uno');
  assert.equal(await memo('t2', 1000, async () => 'dos'), 'dos');
});

test('caché pública: el navegador guarda 20 s y el borde 30 s', () => {
  assert.match(PUBLIC_CACHE, /max-age=20/);
  assert.match(PUBLIC_CACHE, /s-maxage=30/);
});

test('skin.css: respeta las reglas del proyecto', () => {
  const css = readFileSync(new URL('../src/styles/components/skin.css', import.meta.url), 'utf8');
  assert.doesNotMatch(css, /100vh/);
  assert.doesNotMatch(css, /z-index:\s*\d/);
  assert.doesNotMatch(css, /max-width:\s*\d+px\)/);
  // la marca nunca se usa para el color de los textos mezclada: no hay "color: color-mix"
  assert.doesNotMatch(css, /[;{]\s*color:\s*color-mix/);
  for (const m of css.matchAll(/@media \(min-width: (\d+)px\)/g)) assert.ok([480, 768, 1024, 1280].includes(Number(m[1])));
});

test('el inicio usa la memoria y la tienda carga la precarga', () => {
  const page = readFileSync(new URL('../src/pages/t/[tenant]/index.astro', import.meta.url), 'utf8');
  assert.match(page, /memo\(`home:\$\{tenant\.id\}`/);
  assert.match(readFileSync(new URL('../src/scripts/store.ts', import.meta.url), 'utf8'), /prefetch\.ts/);
});
