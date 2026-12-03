import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { contrastRatio, ensureContrast, readableOn } from '../src/lib/contrast.ts';
import { BREAKPOINTS } from '../src/lib/breakpoints.ts';

const css = readFileSync('src/styles/tokens.css', 'utf8');
const tok: Record<string, string> = {};
for (const m of css.matchAll(/--color-([a-z-]+):\s*(#[0-9a-f]{3,6});/gi)) tok[m[1]!] = m[2]!;

// [primer plano, fondo, mínimo, motivo]
const PAIRS: Array<[string, string, number, string]> = [
  ['ink', 'canvas', 4.5, 'texto'],
  ['ink', 'surface', 4.5, 'texto'],
  ['muted', 'canvas', 4.5, 'texto secundario'],
  ['muted', 'surface', 4.5, 'texto secundario'],
  ['muted', 'surface-muted', 4.5, 'texto secundario'],
  ['on-brand', 'brand', 4.5, 'botón primario'],
  ['brand', 'canvas', 4.5, 'enlaces de marca'],
  ['danger', 'surface', 4.5, 'errores'],
  ['success', 'surface', 4.5, 'éxito'],
  ['warning-ink', 'warning-bg', 4.5, 'avisos'],
  ['border-strong', 'canvas', 3, 'borde de control (UI)'],
  ['border-strong', 'surface', 3, 'borde de control (UI)'],
  ['focus', 'canvas', 3, 'anillo de foco'],
  ['focus', 'surface', 3, 'anillo de foco'],
];

for (const [fg, bg, min, why] of PAIRS) {
  test(`contraste ${fg} / ${bg} ≥ ${min} (${why})`, () => {
    assert.ok(tok[fg] && tok[bg], `token faltante: ${fg} o ${bg}`);
    const r = contrastRatio(tok[fg]!, tok[bg]!);
    assert.ok(r >= min, `${fg} sobre ${bg} = ${r.toFixed(2)}`);
  });
}

test('matemática de contraste', () => {
  assert.equal(Math.round(contrastRatio('#000000', '#ffffff')), 21);
  assert.ok(Math.abs(contrastRatio('#18181b', '#f7f6f3') - 16.39) < 0.05);
});

test('ensureContrast corrige un color de marca débil y respeta uno bueno', () => {
  const weak = '#7fd1c7';
  const fixed = ensureContrast(weak, '#ffffff', 4.5);
  assert.notEqual(fixed, weak);
  assert.ok(contrastRatio(fixed, '#ffffff') >= 4.5);
  assert.equal(ensureContrast('#0e7065', '#ffffff', 4.5), '#0e7065');
  assert.equal(readableOn('#0e7065'), '#ffffff');
  assert.equal(readableOn('#fde68a'), '#18181b');
});

// ── Breakpoints: el CSS solo puede usar min-width con los valores compartidos ──
function walk(dir: string, out: string[] = []): string[] {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(css|astro|svelte)$/.test(f)) out.push(p);
  }
  return out;
}

test('el CSS solo usa breakpoints compartidos (mobile-first)', () => {
  const allowed = new Set<number>(Object.values(BREAKPOINTS));
  const bad: string[] = [];
  for (const file of walk('src')) {
    const text = readFileSync(file, 'utf8');
    for (const m of text.matchAll(/@media[^{]*/g)) {
      const q = m[0];
      if (/max-width/.test(q)) bad.push(`${file}: max-width no permitido → ${q.trim()}`);
      for (const w of q.matchAll(/min-width:\s*([\d.]+)(px|em|rem)/g)) {
        if (w[2] !== 'px' || !allowed.has(Number(w[1]))) bad.push(`${file}: ${w[0]}`);
      }
    }
  }
  assert.deepEqual(bad, []);
});

test('no hay z-index con números sueltos', () => {
  const bad: string[] = [];
  for (const file of walk('src')) {
    for (const m of readFileSync(file, 'utf8').matchAll(/z-index:\s*([^;}\n]+)/g)) {
      if (!/var\(--z-/.test(m[1]!) && !/^\s*(auto|0)\s*$/.test(m[1]!)) bad.push(`${file}: z-index: ${m[1]}`);
    }
  }
  assert.deepEqual(bad, []);
});

test('no se usa 100vh (barra del navegador móvil): usar svh/dvh', () => {
  const bad: string[] = [];
  for (const file of walk('src')) {
    if (/(?<![a-z])100vh/.test(readFileSync(file, 'utf8'))) bad.push(file);
  }
  assert.deepEqual(bad, []);
});
