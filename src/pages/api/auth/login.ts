import type { APIRoute } from 'astro';
import { safeNext } from '../../../lib/panel/access.ts';
import { firstPanelSlug } from '../../../lib/panel/session.ts';
import { sameOrigin } from '../../../lib/panel/guard.ts';

export const prerender = false;

const back = (error: string, next: string) =>
  `/login?error=${error}${next ? `&next=${encodeURIComponent(next)}` : ''}`;

export const POST: APIRoute = async (context) => {
  const { request, redirect, locals } = context;
  if (!sameOrigin(request)) return new Response('Origen no permitido', { status: 403 });

  const form = await request.formData();
  const email = String(form.get('email') ?? '').trim().slice(0, 254);
  const password = String(form.get('password') ?? '').slice(0, 200);
  const next = safeNext(form.get('next'));
  if (!email || !password) return redirect(back('credenciales', next), 303);

  const { error } = await locals.supabase.auth.signInWithPassword({ email, password });
  // Mismo mensaje para "no existe" y "clave mala": no revelamos qué correos tienen cuenta
  if (error) return redirect(back('credenciales', next), 303);

  if (next) return redirect(next, 303);
  const slug = await firstPanelSlug(locals.supabase);
  return redirect(slug ? `/panel/${slug}` : '/login?error=sin-tienda', 303);
};
