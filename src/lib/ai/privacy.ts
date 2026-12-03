// Privacidad: antes de enviar lo que escribe una persona al modelo se ocultan datos personales evidentes.
// No es perfecto (nadie lo es con texto libre), por eso el chat también avisa «no escribas datos personales».
// Lo que se oculta se cambia por una etiqueta: el original ni se envía al proveedor ni se guarda en la base.
type Rule = [label: string, re: RegExp, fn?: (...a: string[]) => string];
const RULES: Rule[] = [
  ['correo', /[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+/gi],
  ['dato secreto', /\b(contrase(?:ñ|n)a|clave|password|pin|cvv|cvc)\b(\s*(?:es|:|=)?\s*)\S+/gi, (_m, k = '', sep = '') => `${k}${sep}[dato secreto]`],
  ['documento', /\b[VEJGP]\s?-?\s?\d{1,2}\.?\d{3}\.?\d{3}(?:-\d)?\b/gi],
  ['documento', /\b(c[eé]dula|rif|pasaporte|dni|ci)\b\W{0,3}[a-z]?\W?\d[\d.\-]{4,}/gi, (_m, k = '') => `${k} [documento]`],
  ['teléfono', /(?<![\d.,$])(?:\+?58[\s.-]?)?\(?0?4(?:12|14|16|24|26)\)?[\s.-]?\d{3}[\s.-]?\d{2}[\s.-]?\d{2}(?!\d)/g],
  ['tarjeta o cuenta', /(?<![\d.])\d(?:[ -]?\d){11,23}(?!\d)/g],
  ['teléfono', /(?<![\d.,$])\+?\d(?:[\s.()-]?\d){7,14}(?![\d.,]?\d)/g],
];

export function redact(input: unknown): { text: string; count: number } {
  let text = String(input ?? '');
  let count = 0;
  for (const [label, re, fn] of RULES) {
    text = text.replace(re, (...a: unknown[]) => {
      count++;
      return fn ? fn(...(a as string[])) : `[${label}]`;
    });
  }
  return { text, count };
}
