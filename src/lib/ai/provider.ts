// Conexión con el modelo. Hoy: Gemini (barato). Se puede cambiar de proveedor sin tocar el resto del asistente.
// La clave GEMINI_API_KEY es un secreto: va en Cloudflare / .dev.vars, NUNCA en el repositorio ni en el navegador.
import { readEnv } from '../env.ts';
import { MODEL } from './config.ts';
import type { CallModel, ModelReply, Msg, ToolDef } from './types.ts';

const upper = (s: unknown): unknown => {
  if (Array.isArray(s)) return s.map(upper);
  if (s && typeof s === 'object') return Object.fromEntries(Object.entries(s).map(([k, v]) => [k, k === 'type' && typeof v === 'string' ? v.toUpperCase() : upper(v)]));
  return s;
};

/** Mensajes neutros → formato de Gemini. */
export function toContents(messages: Msg[]): unknown[] {
  const out: unknown[] = [];
  for (const m of messages) {
    if (m.role === 'user') out.push({ role: 'user', parts: [{ text: m.text }] });
    else if (m.role === 'assistant') out.push({ role: 'model', parts: m.rawParts?.length ? m.rawParts : [{ text: m.text || '…' }] });
    else out.push({ role: 'user', parts: m.results.map((r) => ({ functionResponse: { name: r.name, response: { content: r.response } } })) });
  }
  return out;
}

/** Gemini rechaza un objeto "properties" vacío: si la herramienta no tiene parámetros, se omite "parameters". */
export function declare(t: ToolDef): Record<string, unknown> {
  const d: Record<string, unknown> = { name: t.name, description: t.description };
  if (Object.keys(t.parameters?.properties ?? {}).length) d.parameters = upper(t.parameters);
  return d;
}

const gemini: CallModel = async ({ system, messages, tools }) => {
  const key = await readEnv('GEMINI_API_KEY');
  if (!key) return { disabled: true };
  const model = (await readEnv('AI_MODEL')) || MODEL;
  const body: Record<string, unknown> = {
    systemInstruction: { parts: [{ text: system }] },
    contents: toContents(messages),
    generationConfig: { temperature: 0.3, maxOutputTokens: 700 },
  };
  if (tools.length) body.tools = [{ functionDeclarations: tools.map(declare) }];

  const call = () =>
    fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(25_000),
    });
  let res = await call();
  // Saturación momentánea: un reintento corto
  if (res.status === 429 || res.status === 503) {
    await new Promise((r) => setTimeout(r, 1500));
    res = await call();
  }
  if (!res.ok) {
    const detail = (await res.text()).slice(0, 400);
    console.error('gemini', res.status, model, detail);
    return { error: true, status: res.status, detail };
  }
  const json: any = await res.json();
  const parts: any[] = json?.candidates?.[0]?.content?.parts ?? [];
  return {
    text: parts.map((p) => p.text ?? '').join('').trim(),
    calls: parts.filter((p) => p.functionCall).map((p) => ({ name: p.functionCall.name as string, args: (p.functionCall.args ?? {}) as Record<string, any> })),
    rawParts: parts.length ? parts : null,
    usage: { in: json?.usageMetadata?.promptTokenCount ?? 0, out: json?.usageMetadata?.candidatesTokenCount ?? 0 },
  };
};

/** Modo de prueba (AI_PROVIDER=mock): no gasta nada y deja probar toda la pantalla sin clave. */
export const mock: CallModel = async ({ messages, tools }) => {
  const last = messages[messages.length - 1]!;
  const names = new Set(tools.map((t) => t.name));
  const say = (text: string, calls: ModelReply extends infer R ? any[] : never = []): ModelReply => ({ text, calls, usage: { in: 40, out: 20 } });
  if (last.role === 'tool') {
    const r = last.results[0]!;
    const d = (r.response ?? {}) as Record<string, any>;
    if (d.error) return say(String(d.error));
    if (r.name === 'buscar_productos') return d.productos?.length ? say('', [{ name: 'mostrar_productos', args: { ids: d.productos.slice(0, 4).map((p: any) => p.id) } }]) : say('No encontré productos con eso. ¿Quieres ver todo el catálogo?');
    if (r.name === 'mostrar_productos') return say(`Te muestro ${d.mostrados ?? 0}. Toca uno para verlo.`);
    if (r.name === 'info_tienda') return say(d.informacion_del_comerciante ? `Esto es lo que sé: ${d.informacion_del_comerciante}` : 'Esa información no la tengo a la mano. Puedes confirmarla por WhatsApp.');
    if (r.name === 'resumen_pedidos') return say(`Del ${d.desde} al ${d.hasta} hay ${d.pedidos} pedidos. Ingresos: $${d.ingresos_usd_sin_cancelados}.`);
    return say('Listo, aquí tienes el resultado.');
  }
  const t = last.text.toLowerCase();
  const call = (name: string, args: Record<string, unknown>) => (names.has(name) ? say('', [{ name, args }]) : null);
  return (
    (/envio|envío|pago|horario|pol[ií]tica/.test(t) && call('info_tienda', {})) ||
    (/resumen|hoy|ventas/.test(t) && call('resumen_pedidos', {})) ||
    (/vendid|ranking/.test(t) && call('productos_mas_vendidos', {})) ||
    (/stock/.test(t) && call('stock_bajo', {})) ||
    (/pedido/.test(t) && call('listar_pedidos', { limite: 5 })) ||
    (/busc|tien|precio|quier|product|econ|barat|algo/.test(t) && call('buscar_productos', { consulta: last.text.slice(0, 60), orden: /econ|barat/.test(t) ? 'precio_asc' : undefined })) ||
    say('Hola, soy el asistente (modo de prueba). Pregúntame por productos o pedidos.')
  );
};

export const callModel: CallModel = async (input) => ((await readEnv('AI_PROVIDER')) === 'mock' ? mock(input) : gemini(input));
