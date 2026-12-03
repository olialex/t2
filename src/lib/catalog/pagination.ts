/** Ventana de páginas: [1, '…', 4, 5, 6, '…', 20]. */
export function pageWindow(current: number, total: number, span = 1): Array<number | '…'> {
  if (total <= 1) return [];
  const keep = new Set<number>([1, total]);
  for (let i = current - span; i <= current + span; i++) if (i >= 1 && i <= total) keep.add(i);
  const sorted = [...keep].sort((a, b) => a - b);
  const out: Array<number | '…'> = [];
  sorted.forEach((n, i) => {
    if (i > 0 && n - sorted[i - 1]! > 1) out.push('…');
    out.push(n);
  });
  return out;
}

export const totalPages = (total: number, pageSize: number): number => Math.max(1, Math.ceil(total / pageSize));
