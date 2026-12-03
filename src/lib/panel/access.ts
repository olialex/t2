// Reglas de acceso del panel que NO dependen de la base de datos (fáciles de probar).

export type Role = 'superadmin' | 'admin' | 'staff';

export const isRole = (v: unknown): v is Role => v === 'superadmin' || v === 'admin' || v === 'staff';

/** Secciones que el personal (staff) puede abrir. */
export const STAFF_SECTIONS: readonly string[] = ['pedidos', 'inventario'];

/** "/panel/demo/pedidos/ABC" → "pedidos"; "/panel/demo" → "". */
export function sectionOf(pathname: string, slug: string): string {
  const prefix = `/panel/${slug}`;
  if (pathname !== prefix && !pathname.startsWith(`${prefix}/`)) return '';
  return pathname.slice(prefix.length).split('/').filter(Boolean)[0] ?? '';
}

export const staffMayOpen = (pathname: string, slug: string): boolean =>
  STAFF_SECTIONS.includes(sectionOf(pathname, slug));

/** Secciones solo del superadmin: el diseño de la tienda lo controla la plataforma, no el cliente. */
export const SUPERADMIN_SECTIONS: readonly string[] = ['apariencia'];

/** ¿Este rol puede abrir esta ruta del panel? (el menú ya oculta lo que no le toca; esto lo hace cumplir) */
export function roleMayOpen(role: Role, pathname: string, slug: string): boolean {
  if (role === 'staff') return staffMayOpen(pathname, slug);
  if (role === 'admin') return !SUPERADMIN_SECTIONS.includes(sectionOf(pathname, slug));
  return true;
}

export const isActiveTenant = (t: { status?: string } | null | undefined): boolean => t?.status === 'active';

export const SUSPENDED_TEXT =
  'Esta tienda está suspendida. Para reactivarla, comunícate con quien administra la plataforma.';

/** Solo se permite volver a una página del panel (evita redirecciones a sitios externos). */
export function safeNext(value: unknown): string {
  if (typeof value !== 'string') return '';
  if (!/^\/panel\/[a-z0-9-]+(\/[A-Za-z0-9._~\-\/]*)?(\?[^\s]*)?$/.test(value)) return '';
  if (value.includes('//') || value.includes('..')) return '';
  return value;
}

export interface NavItem { id: string; label: string; href: string; icon: string }

/** Secciones ya construidas. Cada parte nueva del plan añade la suya aquí. */
export const READY_SECTIONS: readonly string[] = ['inicio', 'pedidos', 'productos', 'inventario', 'apariencia', 'ajustes', 'asistente'];

const ALL_ITEMS: Array<{ id: string; label: string; icon: string; roles: readonly Role[] }> = [
  { id: 'inicio', label: 'Inicio', icon: 'home', roles: ['superadmin', 'admin'] },
  { id: 'pedidos', label: 'Pedidos', icon: 'orders', roles: ['superadmin', 'admin', 'staff'] },
  { id: 'productos', label: 'Productos', icon: 'package', roles: ['superadmin', 'admin'] },
  { id: 'inventario', label: 'Inventario', icon: 'package', roles: ['staff'] },
  { id: 'apariencia', label: 'Apariencia', icon: 'palette', roles: ['superadmin'] },
  { id: 'ajustes', label: 'Ajustes', icon: 'settings', roles: ['superadmin', 'admin'] },
  { id: 'asistente', label: 'Asistente', icon: 'sparkles', roles: ['superadmin', 'admin'] },
];

/** Menú según el rol: quien no tiene permiso NO ve el ítem (no se muestra deshabilitado). */
export function navFor(role: Role, slug: string, ready: readonly string[] = READY_SECTIONS): NavItem[] {
  return ALL_ITEMS.filter((i) => i.roles.includes(role) && ready.includes(i.id)).map((i) => ({
    id: i.id,
    label: i.label,
    icon: i.icon,
    href: i.id === 'inicio' ? `/panel/${slug}` : `/panel/${slug}/${i.id}`,
  }));
}

/** Página de inicio según el rol (el personal no tiene "Inicio"). */
export const homeFor = (role: Role, slug: string): string => (role === 'staff' ? `/panel/${slug}/pedidos` : `/panel/${slug}`);
