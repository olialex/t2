// SEO: datos estructurados (JSON-LD), sitemap y robots. Funciones puras: se prueban sin servidor.

/** JSON seguro para pegar dentro de <script type="application/ld+json"> (sin cerrar la etiqueta por accidente). */
export function jsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

export interface Crumb { name: string; url: string }

export function breadcrumbLd(items: Crumb[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, item: c.url })),
  };
}

export function organizationLd(o: { name: string; url: string; sameAs?: string[]; phone?: string | null }) {
  const sameAs = (o.sameAs ?? []).filter((u) => /^https:\/\//.test(u));
  return {
    '@context': 'https://schema.org',
    '@type': 'Store',
    name: o.name,
    url: o.url,
    ...(sameAs.length ? { sameAs } : {}),
    ...(o.phone && /^\d{7,15}$/.test(o.phone) ? { telephone: `+${o.phone}` } : {}),
  };
}

const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

export interface SitemapUrl { loc: string; lastmod?: string | null }

/** Sitemap estándar. Máximo 50 000 direcciones por archivo (límite del protocolo). */
export function sitemapXml(urls: SitemapUrl[]): string {
  const body = urls.slice(0, 50_000).map((u) => {
    const d = u.lastmod ? new Date(u.lastmod) : null;
    const last = d && !Number.isNaN(d.getTime()) ? `<lastmod>${d.toISOString().slice(0, 10)}</lastmod>` : '';
    return `<url><loc>${xml(u.loc)}</loc>${last}</url>`;
  }).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${body}</urlset>`;
}

/** robots.txt general: el buscador puede ver las tiendas pero no el panel, las APIs, el carrito ni los pedidos. */
export function robotsTxt(sitemaps: string[] = []): string {
  const lines = [
    'User-agent: *',
    'Disallow: /panel/',
    'Disallow: /api/',
    'Disallow: /login',
    'Disallow: /t/*/carrito',
    'Disallow: /t/*/pedido/',
    'Disallow: /kit',
    ...sitemaps.map((s) => `Sitemap: ${s}`),
  ];
  return lines.join('\n') + '\n';
}
