// Formas de pago que la tienda dice aceptar. Solo INFORMATIVO: el pago real se acuerda por WhatsApp.
export const PAYMENT_METHODS: Record<string, string> = {
  cashea: 'Cashea',
  pago_movil: 'Pago Móvil',
  zelle: 'Zelle',
  transferencia: 'Transferencia',
  efectivo: 'Efectivo',
  binance: 'Binance Pay',
  punto: 'Punto de venta',
};

export interface Payments { methods: string[]; note: string; showCart: boolean }

const clean = (v: unknown, max: number): string =>
  typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '';

export function cleanPayments(raw: unknown): Payments {
  const p = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const chosen = Array.isArray(p.methods) ? p.methods : [];
  return {
    methods: Object.keys(PAYMENT_METHODS).filter((k) => chosen.includes(k)),
    note: clean(p.note, 160),
    showCart: p.showCart !== false,
  };
}

/** Forma de pago elegida por quien compra → su nombre, solo si la tienda la tiene activada. */
export const chosenLabel = (p: Payments, key: unknown): string =>
  typeof key === 'string' && p.methods.includes(key) ? (PAYMENT_METHODS[key] ?? '') : '';
