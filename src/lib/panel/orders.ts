// Estados de un pedido y reglas del panel de Pedidos (puro, sin base de datos).
import { formatUsd } from '../money.ts';
import { normalizePhone } from '../phone.ts';

export type OrderStatus = 'pending' | 'confirmed' | 'paid' | 'completed' | 'cancelled';

/** Las MISMAS transiciones que permite la base de datos. */
export const STATUS: Record<OrderStatus, { label: string; tab: string; next: OrderStatus[] }> = {
  pending: { label: 'Por confirmar', tab: 'Por confirmar', next: ['confirmed', 'cancelled'] },
  confirmed: { label: 'Confirmado', tab: 'Confirmados', next: ['paid', 'cancelled'] },
  paid: { label: 'Pagado', tab: 'Pagados', next: ['completed', 'cancelled'] },
  completed: { label: 'Completado', tab: 'Completados', next: [] },
  cancelled: { label: 'Cancelado', tab: 'Cancelados', next: [] },
};

export const STATUS_ORDER: OrderStatus[] = ['pending', 'confirmed', 'paid', 'completed', 'cancelled'];

export const ACTION_LABEL: Record<OrderStatus, string> = {
  pending: 'Volver a por confirmar',
  confirmed: 'Confirmar pedido',
  paid: 'Marcar como pagado',
  completed: 'Completar pedido',
  cancelled: 'Cancelar pedido',
};

export const isStatus = (v: unknown): v is OrderStatus => typeof v === 'string' && v in STATUS;
export const canMove = (from: OrderStatus, to: OrderStatus): boolean => STATUS[from].next.includes(to);

/** Botón principal = la siguiente acción "normal"; cancelar queda aparte como acción secundaria. */
export function primaryAction(from: OrderStatus): OrderStatus | null {
  return STATUS[from].next.find((s) => s !== 'cancelled') ?? null;
}
export const canCancel = (from: OrderStatus): boolean => canMove(from, 'cancelled');

export const ORDER_CODE_RE = /^[A-Za-z0-9-]{3,40}$/;
export const PAGE_SIZE = 20;

export interface OrderFilters { status: OrderStatus; q: string; page: number }

/** Lee ?estado=&q=&page= de la URL y lo deja seguro. Por defecto abre en "Por confirmar". */
export function parseOrderFilters(params: URLSearchParams): OrderFilters {
  const raw = params.get('estado') ?? '';
  const status = isStatus(raw) ? raw : 'pending';
  // Solo letras, números, espacio, guion y @/. (nada que rompa el filtro `or` de PostgREST)
  const q = (params.get('q') ?? '').replace(/[^\p{L}\p{N} .@#-]/gu, '').replace(/^#/, '').trim().slice(0, 40);
  const page = Math.max(1, Math.min(500, Number.parseInt(params.get('page') ?? '1', 10) || 1));
  return { status, q, page };
}

export function orderHref(base: string, f: Partial<OrderFilters>, current: OrderFilters): string {
  const next = { ...current, page: 1, ...f };
  const p = new URLSearchParams();
  if (next.status !== 'pending') p.set('estado', next.status);
  if (next.q) p.set('q', next.q);
  if (next.page > 1) p.set('page', String(next.page));
  const s = p.toString();
  return s ? `${base}?${s}` : base;
}

/** Mensaje de WhatsApp para el cliente según el estado del pedido. */
export function waMessage(o: { status: OrderStatus; name: string; code: string; total: number | string; shop: string }): string {
  const hi = `Hola ${o.name}, te escribimos de ${o.shop} sobre tu pedido ${o.code}`;
  switch (o.status) {
    case 'pending': return `${hi}. ¿Lo confirmamos? Total: ${formatUsd(o.total)}.`;
    case 'confirmed': return `${hi}. Ya está confirmado. Total: ${formatUsd(o.total)}. ¿Cómo prefieres pagar?`;
    case 'paid': return `${hi}. Recibimos tu pago, ¡gracias! Te avisamos cuando esté listo.`;
    case 'completed': return `${hi}. ¡Gracias por tu compra!`;
    case 'cancelled': return `${hi}. Quedó cancelado. Si quieres, podemos ayudarte con otro pedido.`;
  }
}

/** Enlace wa.me al cliente, o null si el teléfono no es válido. */
export function waLink(phone: string | null | undefined, text: string): string | null {
  const r = normalizePhone(phone ?? '');
  return r.ok ? `https://wa.me/${r.digits}?text=${encodeURIComponent(text)}` : null;
}

const TZ = 'America/Caracas';
export const dateTime = (iso: string): string =>
  new Intl.DateTimeFormat('es-VE', { dateStyle: 'medium', timeStyle: 'short', timeZone: TZ }).format(new Date(iso));

/** "hace 5 min", "hace 3 h", "ayer"… (para la lista). */
export function relativeTime(iso: string, now: number = Date.now()): string {
  const mins = Math.round((now - new Date(iso).getTime()) / 60_000);
  if (mins < 1) return 'ahora';
  if (mins < 60) return `hace ${mins} min`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `hace ${hours} h`;
  const days = Math.round(hours / 24);
  if (days === 1) return 'ayer';
  if (days < 30) return `hace ${days} días`;
  return dateTime(iso).split(',')[0] ?? '';
}
