// Utilidades HTTP de los endpoints del asistente.
export const json = (data: unknown, status = 200): Response =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

/** Lee el cuerpo JSON (máx. 6 KB). Devuelve null si no es un objeto válido. */
export async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const raw = await request.text();
    if (raw.length > 6000) return null;
    const b = JSON.parse(raw);
    return b && typeof b === 'object' && !Array.isArray(b) ? (b as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Identificador anónimo del visitante (lo genera el navegador). Solo sirve para agrupar su conversación. */
export const cleanSession = (v: unknown): string | null => (typeof v === 'string' && /^[A-Za-z0-9-]{8,64}$/.test(v) ? v : null);
