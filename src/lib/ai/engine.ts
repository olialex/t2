// Bucle del asistente: el modelo pide funciones → las ejecutamos aquí (con permisos y límites) → el modelo redacta.
// Lo que va a la pantalla como TARJETA (productos, tablas, enlaces) sale de las herramientas, nunca del texto del modelo.
import { LIMITS } from './config.ts';
import { callModel } from './provider.ts';
import type { CallModel, Msg, ToolDef, Ui } from './types.ts';

export type ChatResult =
  | { disabled: true }
  | { error: true; status?: number; detail?: string }
  | { reply: string; ui: Ui[]; tokens: { in: number; out: number } };

export async function runChat(a: { system: string; tools: ToolDef[]; history: Msg[]; userText: string; model?: CallModel }): Promise<ChatResult> {
  const model = a.model ?? callModel;
  const messages: Msg[] = [...a.history, { role: 'user', text: a.userText }];
  const byName = new Map(a.tools.map((t) => [t.name, t]));
  const ui: Ui[] = [];
  let tin = 0;
  let tout = 0;

  for (let step = 0; step <= LIMITS.maxToolSteps; step++) {
    // En la última vuelta no se ofrecen herramientas: obliga al modelo a responder con lo que ya tiene
    const r = await model({ system: a.system, messages, tools: step < LIMITS.maxToolSteps ? a.tools : [] });
    if ('disabled' in r) return { disabled: true };
    if ('error' in r) return r;
    tin += r.usage.in;
    tout += r.usage.out;
    if (!r.calls.length) return { reply: r.text || 'No pude armar una respuesta. ¿Puedes decirlo de otra forma?', ui, tokens: { in: tin, out: tout } };

    messages.push({ role: 'assistant', text: r.text, rawParts: r.rawParts });
    const results: Array<{ name: string; response: unknown }> = [];
    for (const call of r.calls.slice(0, 3)) {
      const tool = byName.get(call.name);
      let out: { data: Record<string, unknown>; ui?: Ui | null };
      try {
        out = tool ? await tool.run(call.args ?? {}) : { data: { error: 'Función desconocida.' } };
      } catch (e) {
        console.error('ai tool', call.name, (e as Error)?.message);
        out = { data: { error: 'No se pudo consultar ese dato ahora.' } };
      }
      if (out.ui) ui.push(out.ui);
      results.push({ name: call.name, response: out.data });
    }
    messages.push({ role: 'tool', results });
  }
  return { reply: 'Necesito más datos para responder. ¿Puedes ser más específico?', ui, tokens: { in: tin, out: tout } };
}
