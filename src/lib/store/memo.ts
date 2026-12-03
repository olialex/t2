// Memoria corta por servidor (isolate de Cloudflare). Sirve para no repetir consultas a Supabase
// con datos públicos de la tienda (los mismos para todos los visitantes) durante unos segundos.
// Nunca guardes aquí nada que dependa del usuario.
interface Entry<T> { at: number; value?: T; pending?: Promise<T> }

const store = new Map<string, Entry<unknown>>();
const MAX_ENTRIES = 200;

export const MEMO_TTL_MS = 30_000;

/** Devuelve el valor guardado si tiene menos de `ttl` ms; si no, lo calcula. Dos pedidos a la vez comparten un solo cálculo. */
export async function memo<T>(key: string, ttl: number, load: () => Promise<T>, now: () => number = Date.now): Promise<T> {
  const hit = store.get(key) as Entry<T> | undefined;
  if (hit && now() - hit.at < ttl) {
    if (hit.pending) return hit.pending;
    return hit.value as T;
  }
  const pending = load();
  store.set(key, { at: now(), pending });
  if (store.size > MAX_ENTRIES) {
    const oldest = store.keys().next().value;
    if (oldest !== undefined) store.delete(oldest);
  }
  try {
    const value = await pending;
    store.set(key, { at: now(), value });
    return value;
  } catch (e) {
    store.delete(key); // los errores no se guardan
    throw e;
  }
}

export function clearMemo(): void { store.clear(); }
