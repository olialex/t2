import type { APIRoute } from 'astro';
import { sameOrigin } from '../../../lib/panel/guard.ts';

export const prerender = false;

export const POST: APIRoute = async ({ request, redirect, locals }) => {
  if (!sameOrigin(request)) return new Response('Origen no permitido', { status: 403 });
  await locals.supabase.auth.signOut();
  return redirect('/login', 303);
};
