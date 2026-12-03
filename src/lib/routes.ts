// ÚNICA función que construye URLs de tienda y panel. Prohibido escribir `/t/${slug}` a mano.
import { isValidSlug } from './tenant.ts';

export interface TenantCtx {
  slug: string;
  /** Si el negocio se sirve desde su propio dominio, las URLs de tienda van sin prefijo. */
  ownDomain?: boolean;
}

interface RouteDefs {
  // Tienda
  home: undefined;
  catalog: undefined;
  collection: { slug: string };
  product: { slug: string };
  cart: undefined;
  order: { code: string };
  about: undefined;
  // Panel
  panelHome: undefined;
  panelOrders: undefined;
  panelProducts: undefined;
  panelAppearance: undefined;
  panelSettings: undefined;
  panelAssistant: undefined;
}

export type RouteName = keyof RouteDefs;
export type Query = Record<string, string | number | boolean | null | undefined>;

type Args<N extends RouteName> = RouteDefs[N] extends undefined
  ? [params?: undefined, query?: Query]
  : [params: RouteDefs[N], query?: Query];

const seg = (v: string): string => {
  if (!v || /[/?#]/.test(v)) throw new Error(`Segmento de ruta inválido: "${v}"`);
  return encodeURIComponent(v);
};

function qs(query?: Query): string {
  if (!query) return '';
  const sp = new URLSearchParams();
  for (const key of Object.keys(query).sort()) {
    const v = query[key];
    if (v === null || v === undefined || v === '' || v === false) continue;
    sp.set(key, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : '';
}

export function route<N extends RouteName>(ctx: TenantCtx, name: N, ...args: Args<N>): string {
  if (!isValidSlug(ctx.slug)) throw new Error(`Slug inválido: "${ctx.slug}"`);
  const [params, query] = args as [Record<string, string> | undefined, Query | undefined];
  const store = ctx.ownDomain ? '' : `/t/${ctx.slug}`;
  const panel = `/panel/${ctx.slug}`;
  const p = params ?? {};

  let path: string;
  switch (name as RouteName) {
    case 'home': path = store || '/'; break;
    case 'catalog': path = `${store}/catalogo`; break;
    case 'collection': path = `${store}/coleccion/${seg(p.slug!)}`; break;
    case 'product': path = `${store}/producto/${seg(p.slug!)}`; break;
    case 'cart': path = `${store}/carrito`; break;
    case 'order': path = `${store}/pedido/${seg(p.code!)}`; break;
    case 'about': path = `${store}/nosotros`; break;
    case 'panelHome': path = panel; break;
    case 'panelOrders': path = `${panel}/pedidos`; break;
    case 'panelProducts': path = `${panel}/productos`; break;
    case 'panelAppearance': path = `${panel}/apariencia`; break;
    case 'panelSettings': path = `${panel}/ajustes`; break;
    case 'panelAssistant': path = `${panel}/asistente`; break;
    default: throw new Error(`Ruta desconocida: ${String(name)}`);
  }
  return path + qs(query);
}
