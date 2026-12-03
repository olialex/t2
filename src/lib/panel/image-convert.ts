// Convierte una foto a WebP en el navegador: versión grande (< 1 MB) + miniatura.
// (Los Workers de Cloudflare no pueden convertir imágenes, por eso se hace aquí.)
const OPTS = { maxBytes: 1024 * 1024 - 20 * 1024, fullWidth: 1400, thumbWidth: 480, qualities: [0.82, 0.74, 0.66, 0.55, 0.45] };
export const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'];
export const MAX_SOURCE_BYTES = 25 * 1024 * 1024; // fotos de celular de hasta 25 MB

function draw(bitmap: ImageBitmap, maxWidth: number): HTMLCanvasElement {
  const scale = Math.min(1, maxWidth / bitmap.width);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas;
}
const toBlob = (c: HTMLCanvasElement, q: number) => new Promise<Blob | null>((res) => c.toBlob(res, 'image/webp', q));

export async function convertImage(file: File): Promise<{ full: File; thumb: File }> {
  if (!ACCEPTED_TYPES.includes(file.type)) throw new Error('Usa una foto JPG, PNG o WebP.');
  if (file.size > MAX_SOURCE_BYTES) throw new Error('La foto pesa más de 25 MB.');
  let bitmap: ImageBitmap;
  try { bitmap = await createImageBitmap(file); } catch { throw new Error('No pudimos leer esa foto.'); }
  try {
    const big = draw(bitmap, OPTS.fullWidth);
    let full: Blob | null = null;
    for (const q of OPTS.qualities) {
      const blob = await toBlob(big, q);
      if (!blob) throw new Error('Tu navegador no pudo convertir la foto.');
      if (blob.size <= OPTS.maxBytes) { full = blob; break; }
    }
    if (!full) throw new Error('La foto es demasiado pesada incluso comprimida.');
    const thumb = await toBlob(draw(bitmap, OPTS.thumbWidth), 0.75);
    if (!thumb) throw new Error('No se pudo crear la miniatura.');
    return { full: new File([full], 'f.webp', { type: 'image/webp' }), thumb: new File([thumb], 't.webp', { type: 'image/webp' }) };
  } finally {
    bitmap.close?.();
  }
}
