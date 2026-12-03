import { formatBs, formatUsd } from './money.ts';

export interface OrderLine {
  name: string;
  qty: number;
  priceUsd: number;
  /** Opciones elegidas por el comprador, p. ej. ["Talla: M", "Color: Azul"] */
  options?: string[];
}

export interface OrderMessageInput {
  storeName: string;
  code: string;
  customerName: string;
  lines: OrderLine[];
  totalUsd: number;
  notes?: string;
}

const MAX_ENCODED = 1800; // wa.me falla con URLs muy largas

export function buildOrderMessage(o: OrderMessageInput): string {
  const head = [`Hola ${o.storeName}, quiero hacer este pedido.`, `Pedido: ${o.code}`, `Nombre: ${o.customerName}`, ''];
  const tail = ['', `Total: ${formatUsd(o.totalUsd)}`];
  if (o.notes?.trim()) tail.push(`Notas: ${o.notes.trim()}`);

  const lineText = (l: OrderLine): string =>
    `• ${l.qty} x ${l.name}${l.options?.length ? ` (${l.options.join(', ')})` : ''} — ${formatUsd(l.priceUsd * l.qty)}`;

  const build = (n: number): string => {
    const shown = o.lines.slice(0, n).map(lineText);
    if (n < o.lines.length) shown.push(`…y ${o.lines.length - n} producto(s) más (ver el pedido ${o.code}).`);
    return [...head, ...shown, ...tail].join('\n');
  };

  let n = o.lines.length;
  let text = build(n);
  while (encodeURIComponent(text).length > MAX_ENCODED && n > 1) {
    n -= 1;
    text = build(n);
  }
  return text;
}

export function buildWhatsAppUrl(phoneDigits: string, text: string): string {
  if (!/^\d{7,15}$/.test(phoneDigits)) throw new Error('Teléfono inválido para WhatsApp');
  return `https://wa.me/${phoneDigits}?text=${encodeURIComponent(text)}`;
}

/** Resumen que devuelve la función SQL create_order. */
export interface OrderSummary {
  order_number: number | string;
  public_code: string;
  tenant_name: string;
  customer_name: string;
  items?: Array<{ name: string; quantity: number; options?: Record<string, string> | null; line_total_usd: number | string }>;
  total_usd: number | string;
  show_bs?: boolean;
  total_bs?: number | string | null;
  rate?: number | string | null;
  notes?: string | null;
  whatsapp_number: string;
}

/** Enlace de WhatsApp con el pedido ya registrado (el número del mensaje es el de la tienda). */
export function buildSummaryUrl(s: OrderSummary, panelUrl?: string): string {
  const lines = [`*Pedido #${s.order_number}* (${s.public_code})`, `Tienda: ${s.tenant_name}`, `Cliente: ${s.customer_name}`, ''];
  for (const i of s.items ?? []) {
    const opts = i.options ? Object.entries(i.options).map(([k, v]) => `${k}: ${v}`).join(', ') : '';
    lines.push(`• ${i.quantity} x ${i.name}${opts ? ` (${opts})` : ''} — ${formatUsd(i.line_total_usd)}`);
  }
  lines.push('', `*Total: ${formatUsd(s.total_usd)}*`);
  if (s.show_bs && s.total_bs != null) lines.push(`≈ ${formatBs(s.total_bs)} (tasa ${s.rate})`);
  if (s.notes) lines.push('', `Notas: ${s.notes}`);
  lines.push('', 'Hola, quiero confirmar este pedido.');
  if (panelUrl) lines.push('', `Panel de la tienda: ${panelUrl}`);
  return buildWhatsAppUrl(String(s.whatsapp_number).replace(/\D/g, ''), lines.join('\n'));
}
