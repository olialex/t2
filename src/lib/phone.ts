import { DEFAULT_COUNTRY_CODE } from './config.ts';

export type PhoneResult =
  | { ok: true; digits: string }
  | { ok: false; reason: 'empty' | 'too_short' | 'too_long' };

/**
 * Normaliza un teléfono a solo dígitos con código de país.
 * "0412-555 1234" → "584125551234". Exige 7–15 dígitos (igual que la base de datos).
 */
export function normalizePhone(input: string, countryCode: string = DEFAULT_COUNTRY_CODE): PhoneResult {
  let d = String(input ?? '').replace(/\D+/g, '');
  if (!d) return { ok: false, reason: 'empty' };
  if (d.startsWith('00')) d = d.slice(2);
  else if (d.startsWith('0')) d = countryCode + d.slice(1);
  if (d.length < 7) return { ok: false, reason: 'too_short' };
  if (d.length > 15) return { ok: false, reason: 'too_long' };
  return { ok: true, digits: d };
}

export const PHONE_ERRORS: Record<'empty' | 'too_short' | 'too_long', string> = {
  empty: 'Escribe tu número de WhatsApp.',
  too_short: 'El número es muy corto. Ejemplo: 0412 555 1234.',
  too_long: 'El número es muy largo. Revisa que no tenga dígitos de más.',
};
