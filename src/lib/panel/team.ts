// Equipo de la tienda (Ajustes → Equipo): limpieza de formularios y lectura de la lista.
import { isUuid } from './products.ts';

export const TEAM_ERRORS: Record<string, string> = {
  email: 'Escribe un correo válido.',
  user_not_found: 'Esa persona todavía no tiene cuenta. Pídele que se registre primero con ese correo y vuelve a intentarlo.',
  is_admin: 'Esa persona es administradora de la tienda. Solo el equipo de la plataforma puede cambiar administradores.',
  forbidden: 'No tienes permiso para esto.',
  invalid_status: 'Estado no válido.',
  guardar: 'No se pudo guardar. Intenta de nuevo.',
};

type FormLike = { get(k: string): unknown };
const EMAIL = /^[^\s@<>"]{1,64}@[^\s@<>"]{1,120}\.[^\s@<>"]{2,24}$/;

export interface StaffValues { email: string; status: 'active' | 'inactive'; canStock: boolean }

export function parseStaffForm(f: FormLike): { values: StaffValues } | { error: string } {
  const email = String(f.get('email') ?? '').trim().toLowerCase();
  if (email.length > 160 || !EMAIL.test(email)) return { error: 'email' };
  return { values: { email, status: f.get('status') === 'inactive' ? 'inactive' : 'active', canStock: f.get('can_stock') === 'on' } };
}

export const parseRemoveForm = (f: FormLike): string | null => {
  const id = String(f.get('user_id') ?? '');
  return isUuid(id) ? id : null;
};

/** El mensaje de error de la base de datos → una clave nuestra (nunca se muestra texto técnico). */
export function teamErrorKey(message: unknown): string {
  const m = String(message ?? '');
  for (const k of ['user_not_found', 'is_admin', 'invalid_status']) if (m.includes(k)) return k;
  if (m.includes('forbidden') || m.includes('42501')) return 'forbidden';
  return 'guardar';
}

export interface Member { userId: string; email: string; role: 'admin' | 'staff'; status: string; canStock: boolean }

export function parseMembers(raw: unknown): Member[] {
  return (Array.isArray(raw) ? raw : []).flatMap((r) => {
    const o = r && typeof r === 'object' ? (r as Record<string, unknown>) : {};
    const role = o.role === 'admin' ? 'admin' : o.role === 'staff' ? 'staff' : null;
    if (!role || typeof o.user_id !== 'string' || !isUuid(o.user_id)) return [];
    return [{ userId: o.user_id, email: String(o.email ?? '').slice(0, 160), role, status: o.status === 'inactive' ? 'inactive' : 'active', canStock: o.can_stock === true }];
  });
}
