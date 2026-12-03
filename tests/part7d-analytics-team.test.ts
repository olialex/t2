import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { deviceFor, parseTrack, referrerHost } from '../src/lib/analytics/track.ts';
import { change, cleanPeriod, parseSummary, rate } from '../src/lib/panel/analytics-data.ts';
import { parseMembers, parseRemoveForm, parseStaffForm, teamErrorKey } from '../src/lib/panel/team.ts';
import { cleanQuery, likePattern } from '../src/lib/store/suggest.ts';

const P = '11111111-1111-4111-8111-111111111111';
const S = 'abcd1234wxyz';
const form = (o: Record<string, string>) => ({ get: (k: string) => o[k] ?? null });

// ── track ──
test('parseTrack: visitas, vistas, agregados y búsquedas válidas', () => {
  assert.deepEqual(parseTrack({ kind: 'visit', session: S, device: 'mobile', referrer: 'Google.com' }), { kind: 'visit', productId: null, query: null, device: 'mobile', referrer: 'google.com', session: S });
  assert.equal(parseTrack({ kind: 'view', session: S, productId: P.toUpperCase() })!.productId, P);
  assert.equal(parseTrack({ kind: 'search', session: S, query: '  camisa   azul ' })!.query, 'camisa azul');
  assert.equal(parseTrack({ kind: 'search_empty', session: S, query: 'x'.repeat(200) })!.query!.length, 60);
});
test('parseTrack: rechaza lo inválido', () => {
  for (const bad of [null, 'x', {}, { kind: 'hack', session: S }, { kind: 'visit', session: 'corto' }, { kind: 'visit', session: 'ABC DEF 123!' },
    { kind: 'view', session: S }, { kind: 'view', session: S, productId: 'no-uuid' }, { kind: 'add', session: S, productId: 5 },
    { kind: 'search', session: S, query: '   ' }, { kind: 'search', session: S }]) assert.equal(parseTrack(bad), null, JSON.stringify(bad));
});
test('parseTrack: dispositivo y referente raros se normalizan', () => {
  const e = parseTrack({ kind: 'visit', session: S, device: 'tv', referrer: 'https://x.com/ruta?a=1' })!;
  assert.equal(e.device, 'desktop'); assert.equal(e.referrer, null, 'solo se acepta un nombre de sitio, no una dirección completa');
  assert.equal(parseTrack({ kind: 'visit', session: S, productId: 'ignorado', query: 'ignorada' })!.productId, null);
});
test('referrerHost: nombre del sitio, vacío si es la misma tienda o no es dirección', () => {
  assert.equal(referrerHost('https://www.google.com/search?q=x', 'tienda.com'), 'google.com');
  assert.equal(referrerHost('https://tienda.com/t/a', 'www.tienda.com'), null);
  assert.equal(referrerHost('no es url', 'x'), null);
  assert.equal(deviceFor(390), 'mobile'); assert.equal(deviceFor(800), 'tablet'); assert.equal(deviceFor(1280), 'desktop');
});

// ── resumen ──
test('parseSummary: datos reales, vacíos y basura', () => {
  const s = parseSummary({ days: 30, totals: { visitors: '12', views: 40, adds: 5, searches: 3, empty_searches: 1 }, orders: { count: 2, revenue: '35.5', prev_count: 1, prev_revenue: 10 },
    daily: [{ day: '2026-11-01', visits: 3 }], products: [{ id: 'a', name: 'Camisa', views: 4, adds: 1, sold: 2, revenue: 20 }], devices: { mobile: 9, tv: 5 }, referrers: [{ ref: 'google.com', n: 4 }] });
  assert.equal(s.totals.visitors, 12); assert.equal(s.orders.revenue, 35.5); assert.deepEqual(s.devices, { mobile: 9 }); assert.equal(s.daily[0]!.orders, 0);
  for (const raw of [null, undefined, 'x', [], { totals: 5, daily: 'no', products: [null, 3] }]) {
    const e = parseSummary(raw); assert.equal(e.totals.visitors, 0); assert.ok(Array.isArray(e.daily) && Array.isArray(e.products)); assert.ok(e.days >= 1);
  }
});
test('change y rate nunca muestran NaN ni Infinity', () => {
  assert.deepEqual(change(10, 0), { text: 'nuevo', tone: 'up' }); assert.deepEqual(change(0, 0), { text: 'sin cambio', tone: 'flat' });
  assert.deepEqual(change(15, 10), { text: '+50%', tone: 'up' }); assert.deepEqual(change(5, 10), { text: '-50%', tone: 'down' });
  assert.equal(rate(1, 0), '—'); assert.equal(rate(1, 8), '12,5%');
  assert.equal(cleanPeriod('7'), 7); assert.equal(cleanPeriod('9999'), 30); assert.equal(cleanPeriod(null), 30);
});

// ── equipo ──
test('parseStaffForm: correo válido, estado y permiso', () => {
  const ok = parseStaffForm(form({ email: ' Ana@Correo.com ', can_stock: 'on', status: 'inactive' }));
  assert.deepEqual('values' in ok && ok.values, { email: 'ana@correo.com', status: 'inactive', canStock: true });
  assert.equal('values' in ok && parseStaffForm(form({ email: 'a@b.co', status: 'raro' })).hasOwnProperty('values'), true);
  for (const bad of ['', 'sin-arroba', 'a@b', 'a b@c.com', '<x>@c.com', 'a@'.padEnd(200, 'b') + '.com']) assert.deepEqual(parseStaffForm(form({ email: bad })), { error: 'email' }, bad);
  const d = parseStaffForm(form({ email: 'a@b.co', status: 'raro' })); assert.equal('values' in d && d.values.status, 'active');
});
test('parseRemoveForm y teamErrorKey', () => {
  assert.equal(parseRemoveForm(form({ user_id: P })), P); assert.equal(parseRemoveForm(form({ user_id: 'x' })), null);
  assert.equal(teamErrorKey('user_not_found'), 'user_not_found'); assert.equal(teamErrorKey('is_admin'), 'is_admin');
  assert.equal(teamErrorKey('forbidden'), 'forbidden'); assert.equal(teamErrorKey('new row violates...'), 'guardar'); assert.equal(teamErrorKey(undefined), 'guardar');
});
test('parseMembers: descarta filas raras', () => {
  const m = parseMembers([{ user_id: P, email: 'a@b.co', role: 'staff', status: 'active', can_stock: true }, { user_id: 'x', role: 'staff' }, { user_id: P, role: 'dios' }, null]);
  assert.equal(m.length, 1); assert.equal(m[0]!.canStock, true); assert.deepEqual(parseMembers('no'), []);
});

// ── buscador ──
test('cleanQuery y likePattern: escapan comodines', () => {
  assert.equal(cleanQuery('  a\u0000  b '), 'a b'); assert.equal(cleanQuery(5), ''); assert.equal(cleanQuery('x'.repeat(99)).length, 60);
  assert.equal(likePattern('50%_off\\'), '%50\\%\\_off\\\\%');
});

// ── Revisión de código de endpoints ──
test('/api/track: mismo origen, siempre 204, datos mínimos', () => {
  const src = readFileSync('src/pages/api/track.ts', 'utf8');
  assert.ok(src.includes('origin !== new URL(request.url).origin'));
  assert.ok(src.includes('parseTrack(body)') && src.includes('track_event'));
  assert.ok(!/Set-Cookie|cookies\./i.test(src));
});
test('Equipo: el endpoint usa solo las funciones team_* y exige admin o superadmin', () => {
  const src = readFileSync('src/pages/api/panel/team.ts', 'utf8');
  assert.ok(src.includes("['superadmin', 'admin']") && src.includes('team_set_staff') && src.includes('team_remove_staff'));
  assert.ok(!src.includes('platform_'), 'no usa las funciones de superadmin');
});
// Solo se revisa si el proyecto de la base de datos está junto a este (…/listo-db); si no, se omite.
const DB = ['../db', '../listo-db'].find((d) => existsSync(`${d}/supabase/migrations/20261203000000_equipo.sql`));
test('migraciones: equipo solo permite tocar personal y exige sesión', { skip: !DB }, () => {
  const sql = readFileSync(`${DB}/supabase/migrations/20261203000000_equipo.sql`, 'utf8');
  assert.ok(sql.includes("raise exception 'is_admin'")); assert.ok(sql.includes("values (p_tenant_id, v_user, 'staff'"));
  assert.ok(sql.includes('revoke all on function public.%s from public, anon') && sql.includes('to authenticated'));
  assert.ok(!/to anon/.test(sql));
  const st = readFileSync(`${DB}/supabase/migrations/20261202000000_estadisticas.sql`, 'utf8');
  assert.ok(st.includes('if not exists public.analytics_events') && st.includes('to service_role'));
});
