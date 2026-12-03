// Variables secretas: en Cloudflare vienen del runtime; en local, de .dev.vars (o variables de Astro).
// NUNCA van en el código ni en el repositorio.
export async function readEnv(name: string): Promise<string> {
  try {
    // @ts-ignore: el módulo solo existe dentro del runtime de Cloudflare
    const { env } = await import('cloudflare:workers');
    const v = (env as Record<string, unknown> | undefined)?.[name];
    if (v) return String(v);
  } catch {
    // fuera de Cloudflare: se prueba con las variables de Astro
  }
  const v = (import.meta.env as unknown as Record<string, string | undefined>)[name];
  return v ? String(v) : '';
}
