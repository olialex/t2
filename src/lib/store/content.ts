// Lee, de forma defensiva, lo que la tienda necesita de tenant_settings.content (formato ya guardado).
import { cleanFilterConfig, type FilterConfig } from '../catalog/filter-config.ts';
import { cleanTarget } from '../catalog/targets.ts';
import { cleanPayments, type Payments } from './payments.ts';
import { cleanHome, type HomeConfig } from './home.ts';
import { cleanLocations, type Location } from './locations.ts';

const text = (v: unknown, max: number, fallback = ''): string =>
  typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : fallback;

function httpsUrl(v: unknown): string | null {
  try {
    const u = new URL(String(v));
    return u.protocol === 'https:' ? u.href : null;
  } catch {
    return null;
  }
}

export interface HeroButton { label: string; target: string; style: 'primary' | 'subtle' }
export interface StoreContent {
  brand: { logoUrl: string | null; logoMobileUrl: string | null; showName: boolean };
  announcement: string;
  hero: { eyebrow: string; title: string; subtitle: string; imageUrl: string | null; imageMobileUrl: string | null; buttons: HeroButton[] } | null;
  footer: { about: string; socials: Array<{ label: string; url: string }>; showWhatsapp: boolean };
  filters: FilterConfig;
  payments: Payments;
  home: HomeConfig;
  locations: Location[];
}

export function parseStoreContent(raw: unknown, tenantName: string): StoreContent {
  const c = raw && typeof raw === 'object' ? (raw as Record<string, any>) : {};
  const brand = c.brand ?? {};
  const logoUrl = httpsUrl(brand.logoUrl);
  const logoMobileUrl = httpsUrl(brand.logoMobileUrl);
  const hasLogo = Boolean(logoUrl || logoMobileUrl);
  const showName = !hasLogo || (brand.logoMode ? brand.logoMode !== 'logo' : brand.showName !== false);

  // El hero es la primera sección de tipo "hero"; su primera diapositiva es la portada.
  const sections: any[] = Array.isArray(c.sections) ? c.sections : [];
  const heroSection = sections.find((s) => s?.type === 'hero' && s.enabled !== false);
  let hero: StoreContent['hero'] = null;
  if (heroSection) {
    const p = heroSection.props ?? {};
    const slide = (Array.isArray(p.slides) && p.slides[0]) || p;
    const rawButtons: any[] = Array.isArray(slide.buttons)
      ? slide.buttons
      : [{ label: text(slide.ctaLabel, 30, 'Ver catálogo'), target: slide.ctaTarget, style: 'primary' }];
    hero = {
      eyebrow: text(slide.eyebrow, 40),
      title: text(slide.title, 80, tenantName),
      subtitle: text(slide.subtitle, 200),
      imageUrl: httpsUrl(slide.imageUrl),
      imageMobileUrl: httpsUrl(slide.imageMobileUrl),
      buttons: rawButtons.slice(0, 2).flatMap((b, i) => {
        const label = text(b?.label, 30);
        return label ? [{ label, target: cleanTarget(b?.target), style: (b?.style === 'subtle' || (b?.style !== 'primary' && i > 0) ? 'subtle' : 'primary') as 'primary' | 'subtle' }] : [];
      }),
    };
  }

  const footer = c.footer ?? {};
  const socialsRaw: any[] = Array.isArray(footer.socials)
    ? footer.socials
    : [
        { label: 'Instagram', url: footer.instagram },
        { label: 'Facebook', url: footer.facebook },
        { label: 'TikTok', url: footer.tiktok },
      ];
  const socials = socialsRaw.slice(0, 20).flatMap((s) => {
    const url = httpsUrl(s?.url);
    return url ? [{ label: text(s?.label, 24) || new URL(url).hostname.replace(/^www\./, ''), url }] : [];
  });

  const ann = c.announcement ?? {};
  return {
    brand: { logoUrl, logoMobileUrl, showName },
    announcement: ann.enabled === false ? '' : text(ann.text, 140),
    hero,
    footer: { about: text(footer.about, 240), socials, showWhatsapp: footer.showWhatsapp !== false },
    filters: cleanFilterConfig(c.filters),
    payments: cleanPayments(c.payments),
    home: cleanHome(c.home),
    locations: cleanLocations(c.locations),
  };
}
