// Mide el JS que se envía al navegador (gzip) después de `pnpm build`.
// Parte 0: presupuesto TOTAL de JS de cliente. En la Parte 1 se afina por página.
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const BUDGET_KB = Number(process.env.JS_BUDGET_KB ?? 45);
const roots = ['dist/client/_astro', 'dist/_astro'].filter(existsSync);
if (!roots.length) {
  console.error('No encuentro dist/client/_astro. Corre `pnpm build` primero.');
  process.exit(2);
}

function* files(dir) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) yield* files(p);
    else if (p.endsWith('.js')) yield p;
  }
}

let total = 0;
const rows = [];
for (const root of roots) {
  for (const p of files(root)) {
    const kb = gzipSync(readFileSync(p)).length / 1024;
    total += kb;
    rows.push([kb, p]);
  }
}
rows.sort((a, b) => b[0] - a[0]).forEach(([kb, p]) => console.log(`${kb.toFixed(1).padStart(7)} KB  ${p}`));
console.log(`\nTotal JS de cliente (gzip): ${total.toFixed(1)} KB · presupuesto ${BUDGET_KB} KB`);
if (total > BUDGET_KB) {
  console.error('❌ Presupuesto excedido');
  process.exit(1);
}
console.log('✅ Dentro del presupuesto');
