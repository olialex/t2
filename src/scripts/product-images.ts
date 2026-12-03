// Fotos del producto: convierte a WebP en el navegador, sube una por una y permite ordenar, describir y quitar.
import { convertImage } from '../lib/panel/image-convert.ts';
import { showToast } from './toast.ts';

interface Img { id: string; thumb: string | null; full: string | null; alt: string }

const root = document.querySelector<HTMLElement>('[data-images]');
if (root) init(root);

function init(root: HTMLElement): void {
  const tenant = root.dataset.tenant ?? '';
  const product = root.dataset.product ?? '';
  const max = Number(root.dataset.max ?? 8);
  const list = root.querySelector<HTMLUListElement>('[data-image-list]')!;
  const input = root.querySelector<HTMLInputElement>('[data-file]')!;
  const status = root.querySelector<HTMLElement>('[data-status]')!;
  const productName = document.querySelector<HTMLInputElement>('#f-name');
  let busy = false;

  async function call(body: Record<string, string | Blob>): Promise<Img[]> {
    const fd = new FormData();
    fd.set('tenant', tenant);
    for (const [k, v] of Object.entries(body)) fd.set(k, v);
    const res = await fetch('/api/panel/product-image', { method: 'POST', body: fd, headers: { accept: 'application/json' } });
    const data = (await res.json().catch(() => ({}))) as { images?: Img[]; error?: string };
    if (!res.ok || !data.images) throw new Error(data.error ?? 'No se pudo completar la acción.');
    return data.images;
  }

  function draw(images: Img[], focusId?: string, focusAct?: string): void {
    list.replaceChildren();
    images.forEach((im, i) => {
      const li = document.createElement('li');
      li.className = 'img';
      li.dataset.id = im.id;
      const pic = document.createElement('img');
      pic.src = im.thumb ?? ''; pic.alt = ''; pic.width = 96; pic.height = 96;

      const alt = document.createElement('input');
      alt.type = 'text'; alt.maxLength = 140; alt.value = im.alt; alt.placeholder = productName?.value || 'Describe la foto';
      alt.dataset.alt = '';
      alt.addEventListener('change', async () => {
        try { await call({ action: 'alt', image_id: im.id, alt: alt.value }); showToast('Descripción guardada'); }
        catch (e) { showToast((e as Error).message); }
      });
      const altLabel = document.createElement('label');
      altLabel.className = 'img__alt';
      altLabel.append(`Descripción de la foto ${i + 1}`, alt);

      const actions = document.createElement('div');
      actions.className = 'img__actions';
      const btn = (act: string, text: string, label: string, cls: string, disabled = false) => {
        const b = document.createElement('button');
        b.type = 'button'; b.className = cls; b.textContent = text; b.disabled = disabled;
        b.setAttribute('aria-label', label); b.dataset.act = act;
        b.addEventListener('click', () => void act_(im.id, act));
        return b;
      };
      if (i === 0) { const s = document.createElement('span'); s.className = 'status status--confirmed'; s.textContent = 'Principal'; actions.append(s); }
      else actions.append(btn('primary', 'Hacer principal', `Hacer principal la foto ${i + 1}`, 'btn btn--secondary'));
      actions.append(
        btn('up', '↑', `Subir la foto ${i + 1}`, 'btn btn--secondary btn--icon', i === 0),
        btn('down', '↓', `Bajar la foto ${i + 1}`, 'btn btn--secondary btn--icon', i === images.length - 1),
        btn('delete', 'Quitar', `Quitar la foto ${i + 1}`, 'btn btn--ghost btn--danger-text'),
      );

      const body = document.createElement('div');
      body.className = 'img__body';
      body.append(altLabel, actions);
      li.append(pic, body);
      list.append(li);
    });
    root.querySelector<HTMLLabelElement>('.img-add__btn')!.hidden = images.length >= max;
    document.dispatchEvent(new CustomEvent('product:primary-image', { detail: images[0]?.thumb ?? null }));
    if (focusId) {
      // El foco sigue a la foto; si el botón quedó desactivado (llegó al extremo), pasa al contrario
      const order = [focusAct, focusAct === 'down' ? 'up' : 'down', 'delete'];
      for (const a of order) {
        const target = list.querySelector<HTMLElement>(`[data-id="${focusId}"] [data-act="${a}"]:not(:disabled)`);
        if (target) { target.focus(); break; }
      }
    } else if (focusAct === 'first') list.querySelector<HTMLElement>('[data-act]:not(:disabled)')?.focus();
  }

  // Diálogo propio (con foco atrapado y Escape); si la página no lo trae, cae al aviso del navegador
  function confirmDelete(): Promise<boolean> {
    const dlg = document.getElementById('del-photo');
    const yes = dlg?.querySelector<HTMLElement>('[data-confirm-yes]');
    if (!(dlg instanceof HTMLDialogElement) || !yes) return Promise.resolve(confirm('¿Quitar esta foto?'));
    return new Promise((resolve) => {
      let answer = false;
      const onYes = () => { answer = true; dlg.close(); };
      const onClose = () => { yes.removeEventListener('click', onYes); resolve(answer); };
      yes.addEventListener('click', onYes);
      dlg.addEventListener('close', onClose, { once: true });
      dlg.showModal();
    });
  }

  async function act_(id: string, act: string): Promise<void> {
    if (busy) return;
    if (act === 'delete' && !(await confirmDelete())) return;
    busy = true;
    try {
      const images = await call({ action: act, image_id: id });
      // El foco sigue a la foto que se movió; si se quitó, pasa al primer botón de la lista
      draw(images, act === 'delete' ? undefined : id, act === 'delete' ? 'first' : act === 'primary' ? 'up' : act);
      status.textContent = act === 'delete' ? 'Foto quitada.' : 'Listo.';
    } catch (e) { status.textContent = (e as Error).message; }
    finally { busy = false; }
  }

  // Las fotos que ya vienen dibujadas por el servidor no tienen botones activos: se vuelven a dibujar desde sus datos.
  draw([...list.querySelectorAll<HTMLLIElement>('li.img')].map((li) => ({
    id: li.dataset.id ?? '',
    thumb: li.querySelector('img')?.getAttribute('src') ?? null,
    full: null,
    alt: li.querySelector<HTMLInputElement>('[data-alt]')?.value ?? '',
  })));

  input.addEventListener('change', async () => {
    const files = [...(input.files ?? [])];
    input.value = '';
    if (!files.length || busy) return;
    busy = true;
    let last: Img[] | null = null;
    let done = 0;
    const room = max - list.children.length;
    const problems: string[] = [];
    for (const file of files.slice(0, room)) {
      status.textContent = `Subiendo foto ${done + 1} de ${Math.min(files.length, room)}…`;
      try {
        const { full, thumb } = await convertImage(file);
        last = await call({ action: 'upload', product_id: product, full, thumb });
        done++;
      } catch (e) { problems.push(`${file.name}: ${(e as Error).message}`); }
    }
    if (files.length > room) problems.push(`Solo caben ${max} fotos por producto.`);
    if (last) draw(last);
    status.textContent = [done ? `${done} foto${done === 1 ? '' : 's'} agregada${done === 1 ? '' : 's'}.` : '', ...problems].filter(Boolean).join(' ');
    busy = false;
  });
}
