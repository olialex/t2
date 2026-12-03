// Apariencia (solo superadmin): portada, estilo y textos. Todo se limpia aquí antes de guardarse.
import { cleanTarget } from '../catalog/targets.ts';
import { cleanHex, cleanRatio, resolveBrand, type Ratio, type BrandResult } from '../store/theme.ts';

export const APPEARANCE_ERRORS: Record<string, string> = {
  color: 'El color no es válido. Usa un color como #0e7065.',
  titulo: 'Escribe un título para la portada (máximo 80 caracteres).',
  guardar: 'No se pudo guardar. Intenta de nuevo.',
};

type FormLike = { get(k: string): unknown; getAll(k: string): unknown[] };
const str = (v: unknown, max: number): string =>
  (typeof v === 'string' ? v : '').replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

export function httpsUrl(v: unknown): string {
  try {
    const u = new URL(String(v ?? '').trim());
    return u.protocol === 'https:' && u.href.length <= 500 ? u.href : '';
  } catch {
    return '';
  }
}

// ── Estilo ──
export interface StyleValues { brand: string; radius: 'soft' | 'square'; card: 'classic' | 'clean'; ratio: Ratio; result: BrandResult }
export function parseStyleForm(f: FormLike): { values: StyleValues } | { error: string } {
  const hex = cleanHex(f.get('brand'));
  if (!hex) return { error: 'color' };
  return { values: { brand: hex, radius: f.get('radius') === 'square' ? 'square' : 'soft', card: f.get('card') === 'clean' ? 'clean' : 'classic', ratio: cleanRatio(f.get('ratio')), result: resolveBrand(hex) } };
}
/** Guarda el color tal como se eligió y conserva cualquier otra clave del tema. */
export function applyStyle(theme: unknown, v: StyleValues): Record<string, unknown> {
  const base = theme && typeof theme === 'object' && !Array.isArray(theme) ? { ...(theme as Record<string, unknown>) } : {};
  return { ...base, brand: v.brand, radius: v.radius, card: v.card, ratio: v.ratio };
}

// ── Portada ──
export interface HeroValues {
  enabled: boolean; eyebrow: string; title: string; subtitle: string; imageUrl: string; imageMobileUrl: string;
  buttons: Array<{ label: string; target: string; style: 'primary' | 'subtle' }>;
}
export function parseHeroForm(f: FormLike): { values: HeroValues } | { error: string } {
  const title = str(f.get('title'), 80);
  const enabled = f.get('enabled') === 'on';
  if (enabled && !title) return { error: 'titulo' };
  const buttons: HeroValues['buttons'] = [];
  for (let i = 0; i < 2; i++) {
    const label = str(f.get(`b${i}_label`), 30);
    if (!label) continue;
    buttons.push({ label, target: cleanTarget(f.get(`b${i}_target`)), style: i === 0 ? 'primary' : 'subtle' });
  }
  return { values: { enabled, eyebrow: str(f.get('eyebrow'), 40), title, subtitle: str(f.get('subtitle'), 200), imageUrl: httpsUrl(f.get('imageUrl')), imageMobileUrl: httpsUrl(f.get('imageMobileUrl')), buttons } };
}
/** Pone la portada en la primera sección "hero" (la crea si no existe) sin tocar las demás secciones ni otras diapositivas. */
export function applyHero(content: unknown, h: HeroValues): Record<string, unknown> {
  const c: Record<string, any> = content && typeof content === 'object' && !Array.isArray(content) ? { ...(content as object) } : {};
  const sections: any[] = Array.isArray(c.sections) ? c.sections.map((s) => (s && typeof s === 'object' ? { ...s } : s)) : [];
  const slide = { eyebrow: h.eyebrow, title: h.title, subtitle: h.subtitle, imageUrl: h.imageUrl, imageMobileUrl: h.imageMobileUrl, buttons: h.buttons };
  let i = sections.findIndex((s) => s?.type === 'hero');
  if (i < 0) { sections.unshift({ id: 'hero', type: 'hero', enabled: h.enabled, props: { ...slide } }); i = 0; }
  else {
    const s = sections[i];
    const props = s.props && typeof s.props === 'object' ? { ...s.props } : {};
    if (Array.isArray(props.slides) && props.slides.length) props.slides = [{ ...props.slides[0], ...slide }, ...props.slides.slice(1)];
    else Object.assign(props, slide);
    sections[i] = { ...s, enabled: h.enabled, props };
  }
  c.sections = sections;
  return c;
}
/** Lo contrario: valores actuales para rellenar el formulario. */
export function readHero(content: unknown): HeroValues {
  const c: any = content && typeof content === 'object' ? content : {};
  const s = (Array.isArray(c.sections) ? c.sections : []).find((x: any) => x?.type === 'hero');
  const p = s?.props ?? {};
  const slide = (Array.isArray(p.slides) && p.slides[0]) || p;
  const rawButtons: any[] = Array.isArray(slide.buttons) ? slide.buttons : [];
  return {
    enabled: s ? s.enabled !== false : false,
    eyebrow: str(slide.eyebrow, 40), title: str(slide.title, 80), subtitle: str(slide.subtitle, 200),
    imageUrl: httpsUrl(slide.imageUrl), imageMobileUrl: httpsUrl(slide.imageMobileUrl),
    buttons: rawButtons.slice(0, 2).map((b, i) => ({ label: str(b?.label, 30), target: cleanTarget(b?.target), style: i === 0 ? 'primary' as const : 'subtle' as const })),
  };
}

// ── Textos ──
export interface TextsValues { announcement: string; about: string; showWhatsapp: boolean; socials: Array<{ label: string; url: string }> }
export function parseTextsForm(f: FormLike): TextsValues {
  const labels = f.getAll('soc_label'); const urls = f.getAll('soc_url');
  const socials: TextsValues['socials'] = [];
  for (let i = 0; i < urls.length && socials.length < 20; i++) {
    const url = httpsUrl(urls[i]);
    if (url) socials.push({ label: str(labels[i], 24), url });
  }
  return { announcement: str(f.get('announcement'), 140), about: str(f.get('about'), 240), showWhatsapp: f.get('show_whatsapp') === 'on', socials };
}
export function applyTexts(content: unknown, t: TextsValues): Record<string, unknown> {
  const c: Record<string, any> = content && typeof content === 'object' && !Array.isArray(content) ? { ...(content as object) } : {};
  const footer = c.footer && typeof c.footer === 'object' ? { ...c.footer } : {};
  c.announcement = { enabled: t.announcement !== '', text: t.announcement };
  c.footer = { ...footer, about: t.about, showWhatsapp: t.showWhatsapp, socials: t.socials };
  return c;
}
export function readTexts(content: unknown): TextsValues {
  const c: any = content && typeof content === 'object' ? content : {};
  const f = c.footer ?? {};
  const socials = (Array.isArray(f.socials) ? f.socials : []).flatMap((s: any) => { const url = httpsUrl(s?.url); return url ? [{ label: str(s?.label, 24), url }] : []; });
  return { announcement: c.announcement?.enabled === false ? '' : str(c.announcement?.text, 140), about: str(f.about, 240), showWhatsapp: f.showWhatsapp !== false, socials: socials.slice(0, 20) };
}
