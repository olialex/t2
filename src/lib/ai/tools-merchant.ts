// Herramientas del asistente para el COMERCIANTE. Solo lectura (las acciones que cambian cosas vendrán después, con
// confirmación y registro). Corren con la SESIÓN del comerciante: la base de datos aplica sus permisos (RLS).
import type { SupabaseClient } from '@supabase/supabase-js';
import { STATUS, type OrderStatus } from '../panel/orders.ts';
import { LIMITS } from './config.ts';
import { addDays, applyOrderFilters, cleanFilters, dayEndIso, dayOf, dayStartIso, todayCaracas } from './dates.ts';
import type { ToolDef } from './types.ts';

const money = (n: unknown): number => Math.round(Number(n) * 100) / 100;
const usd = (n: unknown): string => `$${money(n).toFixed(2)}`;
const DATES = {
  desde: { type: 'string', description: 'Fecha inicial AAAA-MM-DD (hora de Caracas). Opcional.' },
  hasta: { type: 'string', description: 'Fecha final AAAA-MM-DD, incluida. Opcional.' },
};
const likeSafe = (s: unknown, n = 60): string => String(s ?? '').replace(/[%_\\,()]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const when = (iso: string): string => Number.isNaN(Date.parse(iso)) ? '' : new Date(iso).toLocaleString('es-VE', { timeZone: 'America/Caracas', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });

/** Herramientas que mandan cifras o datos de pedidos al modelo: se quitan si el comerciante lo desactivó en Ajustes. */
export const SALES_TOOLS = new Set(['resumen_pedidos', 'listar_pedidos', 'productos_mas_vendidos', 'ventas_por_dia']);

export interface MerchantCtx { db: SupabaseClient; tenant: { id: string; slug: string; name: string }; salesOn?: boolean }

export function merchantPrompt(tenantName: string, salesOn: boolean): string {
  return [
    `Eres el asistente del dueño de «${tenantName.replace(/[\r\n]+/g, ' ').slice(0, 60)}» en su panel. Hablas en español, claro y breve.`,
    'REGLAS:',
    '- Usa SOLO lo que devuelven las herramientas. No inventes cifras. Las fechas son hora de Caracas.',
    '- Por ahora solo CONSULTAS: no puedes cambiar precios, stock ni pedidos. Si lo piden, explica que se hace en Productos, Inventario o Pedidos del panel.',
    '- Las tablas se muestran solas en pantalla: no las repitas, resume lo importante (qué subió, qué bajó, qué atender).',
    '- Los montos son dólares (USD).',
    ...(salesOn ? [] : ['PRIVACIDAD: el comerciante desactivó el uso de ventas y pedidos con el asistente. NO tienes herramientas de ventas ni de pedidos: solo productos y stock. Si piden resúmenes de ventas o pedidos, explica que puede activarlo en Ajustes → Asistente.']),
  ].join('\n');
}

export function merchantTools(c: MerchantCtx): ToolDef[] {
  const { db, tenant } = c;
  const base = `/panel/${tenant.slug}`;
  const tools: ToolDef[] = [
    {
      name: 'resumen_pedidos',
      description: 'Cuenta pedidos por estado e ingresos (sin cancelados) en un rango de fechas. Sin fechas = hoy.',
      parameters: { type: 'object', properties: { ...DATES } },
      async run(a) {
        const f = cleanFilters(a);
        if (!f.from && !f.to) f.from = f.to = todayCaracas();
        const { data } = await applyOrderFilters(db.from('orders').select('status, total_usd') as any, tenant.id, f).limit(5000);
        const rows = (data ?? []) as Array<{ status: string; total_usd: number }>;
        const por: Record<string, number> = {};
        let ingresos = 0, validos = 0;
        for (const r of rows) {
          por[r.status] = (por[r.status] ?? 0) + 1;
          if (r.status !== 'cancelled') { ingresos += Number(r.total_usd); validos++; }
        }
        return { data: { desde: f.from ?? null, hasta: f.to ?? null, pedidos: rows.length, por_estado: por, ingresos_usd_sin_cancelados: money(ingresos), ticket_promedio_usd: validos ? money(ingresos / validos) : 0, incompleto: rows.length >= 5000 } };
      },
    },
    {
      name: 'listar_pedidos',
      description: 'Lista pedidos (más recientes primero) con filtros. Máximo 25. La lista se muestra en una tabla: no la repitas.',
      parameters: {
        type: 'object',
        properties: { estado: { type: 'string', enum: Object.keys(STATUS), description: 'pending, confirmed, paid, completed o cancelled' }, ...DATES, texto: { type: 'string', description: 'Cliente, código o número de pedido' }, limite: { type: 'integer' } },
      },
      async run(a) {
        const f = cleanFilters(a);
        const limit = Math.min(LIMITS.maxRows, Math.max(1, Number.parseInt(String(a.limite), 10) || 10));
        const { data, count } = await applyOrderFilters(db.from('orders').select('order_number, public_code, customer_name, status, total_usd, created_at', { count: 'exact' }) as any, tenant.id, f)
          .order('created_at', { ascending: false }).limit(limit);
        const rows = (data ?? []) as Array<{ order_number: number; public_code: string; customer_name: string; status: OrderStatus; total_usd: number; created_at: string }>;
        // Los nombres de clientes van SOLO a la pantalla del comerciante; el modelo recibe únicamente conteos.
        return {
          data: { total_que_coinciden: count ?? rows.length, mostrados: rows.length },
          ui: rows.length ? { type: 'table', title: 'Pedidos', columns: ['Pedido', 'Cliente', 'Estado', 'Total', 'Fecha'], rows: rows.map((r) => [`#${r.order_number} · ${r.public_code}`, r.customer_name, STATUS[r.status]?.label ?? r.status, usd(r.total_usd), when(r.created_at)]), links: rows.map((r) => `${base}/pedidos/${r.public_code}`) } : null,
        };
      },
    },
    {
      name: 'productos_mas_vendidos',
      description: 'Ranking de productos por unidades vendidas (sin cancelados). Sin fechas = últimos 30 días.',
      parameters: { type: 'object', properties: { ...DATES, limite: { type: 'integer' } } },
      async run(a) {
        const f = cleanFilters(a);
        if (!f.from) f.from = addDays(todayCaracas(), -29);
        if (!f.to) f.to = todayCaracas();
        const { data: orders } = await db.from('orders').select('id').eq('tenant_id', tenant.id).neq('status', 'cancelled').gte('created_at', dayStartIso(f.from)).lt('created_at', dayEndIso(f.to)).limit(2000);
        const ids = ((orders ?? []) as Array<{ id: string }>).map((o) => o.id);
        const acc = new Map<string, { q: number; t: number }>();
        for (let i = 0; i < ids.length; i += 200) {
          const { data } = await db.from('order_items').select('name_snapshot, quantity, line_total_usd').in('order_id', ids.slice(i, i + 200));
          for (const it of (data ?? []) as Array<{ name_snapshot: string; quantity: number; line_total_usd: number }>) {
            const cur = acc.get(it.name_snapshot) ?? { q: 0, t: 0 };
            cur.q += it.quantity; cur.t += Number(it.line_total_usd);
            acc.set(it.name_snapshot, cur);
          }
        }
        const top = [...acc.entries()].sort((x, y) => y[1].q - x[1].q).slice(0, Math.min(LIMITS.maxRows, Number.parseInt(String(a.limite), 10) || 10));
        return {
          data: { desde: f.from, hasta: f.to, pedidos_considerados: ids.length, ranking: top.map(([n, v]) => ({ producto: n, unidades: v.q, ingresos_usd: money(v.t) })) },
          ui: top.length ? { type: 'table', title: 'Más vendidos', columns: ['Producto', 'Unidades', 'Ingresos'], rows: top.map(([n, v]) => [n, String(v.q), usd(v.t)]) } : null,
        };
      },
    },
    {
      name: 'ventas_por_dia',
      description: 'Ventas día por día (por defecto los últimos 7 días) COMPARADAS con el período anterior del mismo largo. Úsala para «¿cómo voy?».',
      parameters: { type: 'object', properties: { ...DATES } },
      async run(a) {
        const f = cleanFilters(a);
        let to = f.to ?? todayCaracas();
        let from = f.from ?? addDays(to, -6);
        if (from > to) [from, to] = [to, from];
        const span = Math.min(92, Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400_000) + 1);
        from = addDays(to, -(span - 1));
        const prevTo = addDays(from, -1);
        const prevFrom = addDays(prevTo, -(span - 1));
        const { data } = await db.from('orders').select('status, total_usd, created_at').eq('tenant_id', tenant.id).gte('created_at', dayStartIso(prevFrom)).lt('created_at', dayEndIso(to)).limit(5000);
        const days = new Map<string, { p: number; t: number }>();
        for (let d = from; d <= to; d = addDays(d, 1)) days.set(d, { p: 0, t: 0 });
        const cur = { p: 0, v: 0, t: 0 }, prev = { p: 0, v: 0, t: 0 };
        for (const o of (data ?? []) as Array<{ status: string; total_usd: number; created_at: string }>) {
          const d = dayOf(o.created_at);
          const bucket = d >= from ? cur : prev;
          bucket.p++;
          if (o.status !== 'cancelled') {
            bucket.v++; bucket.t += Number(o.total_usd);
            const day = days.get(d);
            if (day) { day.p++; day.t += Number(o.total_usd); }
          }
        }
        const best = [...days.entries()].sort((x, y) => y[1].t - x[1].t)[0];
        const change = prev.t > 0 ? Math.round(((cur.t - prev.t) / prev.t) * 100) : null;
        return {
          data: {
            desde: from, hasta: to, dias: span, pedidos: cur.p, pedidos_validos: cur.v, ingresos_usd_sin_cancelados: money(cur.t), ticket_promedio_usd: cur.v ? money(cur.t / cur.v) : 0,
            mejor_dia: best && best[1].t > 0 ? { fecha: best[0], ingresos_usd: money(best[1].t) } : null,
            periodo_anterior: { desde: prevFrom, hasta: prevTo, pedidos: prev.p, ingresos_usd: money(prev.t) }, cambio_ingresos_porcentaje: change,
            incompleto: (data ?? []).length >= 5000,
          },
          ui: { type: 'table', title: `Ventas por día (${from} a ${to})`, columns: ['Día', 'Pedidos', 'Ingresos'], rows: [...days.entries()].slice(-31).map(([d, v]) => [d, String(v.p), usd(v.t)]) },
        };
      },
    },
    {
      name: 'stock_bajo',
      description: 'Productos activos con existencias iguales o menores a un umbral (por defecto 5). Ignora los que no controlan stock.',
      parameters: { type: 'object', properties: { umbral: { type: 'integer' } } },
      async run(a) {
        const t = Math.min(1000, Math.max(0, Number.parseInt(String(a.umbral), 10) || 5));
        const { data } = await db.from('products').select('name, stock').eq('tenant_id', tenant.id).eq('is_active', true).not('stock', 'is', null).lte('stock', t).order('stock', { ascending: true }).limit(LIMITS.maxRows);
        const rows = (data ?? []) as Array<{ name: string; stock: number }>;
        return { data: { umbral: t, productos: rows.length }, ui: rows.length ? { type: 'table', title: `Stock ≤ ${t}`, columns: ['Producto', 'Quedan'], rows: rows.map((r) => [r.name, String(r.stock)]), links: [] } : null };
      },
    },
    {
      name: 'consultar_producto',
      description: 'Busca productos por nombre (activos o no): precio, existencias y si están publicados. Úsala para «¿cuánto stock tiene X?».',
      parameters: { type: 'object', properties: { nombre: { type: 'string' } }, required: ['nombre'] },
      async run(a) {
        const q = likeSafe(a.nombre);
        if (q.length < 2) return { data: { error: 'Dime el nombre del producto.' } };
        const { data } = await db.from('products').select('name, price_usd, stock, is_active, regular_price_usd, offer_percent').eq('tenant_id', tenant.id).ilike('name', `%${q}%`).order('name').limit(10);
        const rows = ((data ?? []) as Array<{ name: string; price_usd: number; stock: number | null; is_active: boolean; regular_price_usd: number | null; offer_percent: number | null }>).map((p) => ({
          nombre: p.name, precio_usd: money(p.price_usd), stock: p.stock ?? 'sin control de stock', publicado: Boolean(p.is_active),
          ...(p.regular_price_usd != null && p.offer_percent ? { precio_normal_usd: money(p.regular_price_usd), oferta_porcentaje: p.offer_percent } : {}),
        }));
        return { data: rows.length ? { productos: rows } : { error: 'No encontré productos con ese nombre.' } };
      },
    },
  ];
  return c.salesOn === false ? tools.filter((t) => !SALES_TOOLS.has(t.name)) : tools;
}

export const MERCHANT_SUGGESTIONS = [
  { label: 'Resumen de hoy', text: 'Resumen de hoy' },
  { label: 'Pedidos pendientes', text: 'Muéstrame los pedidos por confirmar' },
  { label: 'Más vendidos del mes', text: 'Productos más vendidos del mes' },
  { label: 'Poco stock', text: '¿Qué productos tienen poco stock?' },
];
