// Flujo de "crear pedido" sin depender de Astro ni de Supabase: recibe sus dependencias, así se prueba en Node.
import { ERRORS, parseCheckoutBody } from './validate.ts';
import { chosenLabel, cleanPayments } from '../store/payments.ts';
import { buildSummaryUrl, type OrderSummary } from '../wa.ts';

export interface CheckoutDeps {
  origin: string; // origen de la solicitud actual (https://sitio)
  headerOrigin: string | null; // cabecera Origin recibida
  findTenant(slug: string): Promise<{ id: string; status: string } | null>;
  getSettings(tenantId: string): Promise<{ whatsapp_number: string | null; content: unknown } | null>;
  countRecent(tenantId: string, minutes: number, phone?: string): Promise<number>;
  createOrder(args: Record<string, unknown>): Promise<{ data: OrderSummary | null; error: { message?: string } | null }>;
}
export interface HandlerResult { status: number; body: Record<string, unknown> }

export async function processCheckout(rawBody: string, deps: CheckoutDeps): Promise<HandlerResult> {
  // Solo aceptamos pedidos enviados desde nuestro propio sitio
  if (deps.headerOrigin && deps.headerOrigin !== deps.origin) return { status: 403, body: { error: 'Origen no permitido.' } };
  if (rawBody.length > 20000) return { status: 413, body: { error: 'Solicitud demasiado grande.' } };

  let json: unknown;
  try { json = JSON.parse(rawBody); } catch { return { status: 400, body: { error: 'Solicitud inválida.' } }; }
  const parsed = parseCheckoutBody(json);
  if (!parsed.ok) return { status: parsed.status, body: { error: parsed.error } };
  const input = parsed.value;

  const tenant = await deps.findTenant(input.tenant);
  if (!tenant || tenant.status !== 'active') return { status: 404, body: { error: ERRORS.TIENDA_NO_DISPONIBLE } };

  const settings = await deps.getSettings(tenant.id);
  if (!settings?.whatsapp_number) return { status: 409, body: { error: 'Esta tienda aún no tiene WhatsApp configurado.' } };

  // Forma de pago que dijo preferir (solo vale si la tienda la tiene activada); va dentro de las notas
  const payLabel = chosenLabel(cleanPayments((settings.content as Record<string, unknown> | null)?.payments), input.payMethod);
  const payLine = payLabel ? `Pago: ${payLabel}\n` : '';
  const notes = payLine + input.notes.slice(0, 500 - payLine.length);

  // Freno anti-abuso: demasiados pedidos seguidos = alguien está probando o haciendo spam
  if ((await deps.countRecent(tenant.id, 10)) >= 30) {
    return { status: 429, body: { error: 'Hay muchos pedidos en este momento. Intenta de nuevo en unos minutos.' } };
  }
  if ((await deps.countRecent(tenant.id, 60, input.phone)) >= 5) {
    return { status: 429, body: { error: 'Ya enviaste varios pedidos. Espera un rato o escríbenos por WhatsApp.' } };
  }

  // El servidor calcula precios y stock: nunca se confía en el navegador
  const { data: summary, error } = await deps.createOrder({
    p_tenant_slug: input.tenant,
    p_customer_name: input.name,
    p_customer_phone: input.phone,
    p_notes: notes,
    p_items: input.items,
    p_client_request_id: input.requestId,
  });

  if (error || !summary) {
    const code = Object.keys(ERRORS).find((k) => error?.message?.includes(k));
    if (code) return { status: 400, body: { error: ERRORS[code] } };
    console.error('create_order falló:', error);
    return { status: 500, body: { error: 'No se pudo crear el pedido. Intenta de nuevo.' } };
  }

  let url: string;
  try {
    url = buildSummaryUrl(summary, `${deps.origin}/panel/${input.tenant}/pedidos/${summary.public_code}`);
  } catch {
    console.error('número de WhatsApp inválido en la tienda', input.tenant);
    return { status: 409, body: { error: 'Esta tienda tiene un WhatsApp mal configurado. Avísale a la tienda.' } };
  }

  return {
    status: 200,
    body: {
      ok: true,
      orderNumber: summary.order_number,
      code: summary.public_code,
      url,
      total: Number(summary.total_usd),
      items: (summary.items ?? []).map((i) => ({ name: i.name, quantity: i.quantity, options: i.options ?? {}, lineTotal: Number(i.line_total_usd) })),
    },
  };
}
