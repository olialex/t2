// Aviso breve y accesible (región role="status" siempre presente en el layout).
let timer: number | undefined;

export function showToast(message: string, link?: { href: string; label: string }): void {
  const region = document.querySelector('.toast-region');
  if (!region) return;
  window.clearTimeout(timer);
  region.replaceChildren();
  const box = document.createElement('div');
  box.className = 'toast';
  const text = document.createElement('span');
  text.textContent = message;
  box.append(text);
  if (link) {
    const a = document.createElement('a');
    a.href = link.href;
    a.textContent = link.label;
    box.append(a);
  }
  region.append(box);
  timer = window.setTimeout(() => region.replaceChildren(), 6000);
}
