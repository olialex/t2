// Validación de lo que llega al endpoint de pedidos (todo viene del navegador: no se confía en nada).
import { cleanOptions, type Options } from '../cart/cart.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG = /^[a-z0-9-]{1,60}$/;

export const ERRORS: Record<string, string> = {
  TIENDA_NO_DISPONIBLE: 'La tienda no está disponible en este momento.',
  NOMBRE_INVALIDO: 'Escribe tu nombre (máximo 80 caracteres).',
  TELEFONO_INVALIDO: 'El teléfono debe tener entre 7 y 15 números.',
  NOTAS_MUY_LARGAS: 'Las notas son muy largas (máximo 500 caracteres).',
  ITEMS_INVALIDOS: 'El carrito no es válido. Revísalo e intenta de nuevo.',
  PRODUCTO_NO_DISPONIBLE: 'Algún producto ya no está disponible. Quítalo del carrito e intenta de nuevo.',
  OPCION_INVALIDA: 'Alguna opción elegida ya no está disponible. Quita ese producto del carrito y vuelve a agregarlo.',
  STOCK_INSUFICIENTE: 'No hay suficiente stock de algún producto. Reduce la cantidad.',
};

export interface CheckoutInput {
  tenant: string;
  items: Array<{ product_id: string; quantity: number; options: Options }>;
  name: string;
  phone: string; // solo dígitos, 7–15
  notes: string;
  payMethod: string;
  requestId: string | null;
}
export type Parsed = { ok: true; value: CheckoutInput } | { ok: false; status: number; error: string };

const fail = (status: number, error: string): Parsed => ({ ok: false, status, error });

export function parseCheckoutBody(body: unknown): Parsed {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return fail(400, 'Solicitud inválida.');
  const b = body as Record<string, unknown>;

  // Trampa para bots: el campo "website" está oculto; una persona nunca lo llena
  if (b.website) return fail(400, 'Solicitud inválida.');

  const tenant = String(b.tenant ?? '');
  if (!SLUG.test(tenant)) return fail(400, 'Tienda inválida.');

  const rawItems = Array.isArray(b.items) ? b.items : null;
  if (!rawItems || rawItems.length < 1 || rawItems.length > 50) return fail(400, ERRORS.ITEMS_INVALIDOS!);
  const items: CheckoutInput['items'] = [];
  for (const r of rawItems) {
    const i = r as Record<string, unknown> | null;
    if (!i || !UUID.test(String(i.product_id)) || !Number.isInteger(i.quantity) || (i.quantity as number) < 1 || (i.quantity as number) > 999) {
      return fail(400, ERRORS.ITEMS_INVALIDOS!);
    }
    const o = i.options;
    if (o != null) {
      const ok = typeof o === 'object' && !Array.isArray(o) && Object.entries(o).length <= 10 &&
        Object.entries(o as Record<string, unknown>).every(([k, v]) => k.length >= 1 && k.length <= 40 && typeof v === 'string' && v.length <= 60);
      if (!ok) return fail(400, ERRORS.ITEMS_INVALIDOS!);
    }
    items.push({ product_id: String(i.product_id), quantity: i.quantity as number, options: cleanOptions(o) });
  }

  const name = String(b.name ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (!name) return fail(400, ERRORS.NOMBRE_INVALIDO!);

  const phone = String(b.phone ?? '').replace(/\D/g, '');
  if (phone.length < 7 || phone.length > 15) return fail(400, ERRORS.TELEFONO_INVALIDO!);

  return {
    ok: true,
    value: {
      tenant,
      items,
      name,
      phone,
      notes: String(b.notes ?? '').trim().slice(0, 500),
      payMethod: String(b.payMethod ?? ''),
      requestId: UUID.test(String(b.clientRequestId)) ? String(b.clientRequestId) : null,
    },
  };
}
