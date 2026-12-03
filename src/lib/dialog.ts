// Comportamiento común de TODOS los <dialog> del sitio (≈0.5 KB, sin framework).
//   data-dialog-open="id"  → abre el diálogo
//   data-dialog-close      → cierra el diálogo que lo contiene
//   clic en el fondo       → cierra
// El navegador ya se encarga de: atrapar el foco, cerrar con Escape y devolver el foco.

export function openDialog(id: string): void {
  const el = document.getElementById(id);
  if (el instanceof HTMLDialogElement && !el.open) el.showModal();
}

export function closeDialog(el: HTMLDialogElement | null): void {
  if (el?.open) el.close();
}

if (typeof document !== 'undefined' && !(window as unknown as { __dialogReady?: boolean }).__dialogReady) {
  (window as unknown as { __dialogReady?: boolean }).__dialogReady = true;
  document.addEventListener('click', (e) => {
    const target = e.target;
    if (!(target instanceof Element)) return;

    const opener = target.closest<HTMLElement>('[data-dialog-open]');
    if (opener) {
      openDialog(opener.dataset.dialogOpen ?? '');
      return;
    }
    if (target.closest('[data-dialog-close]')) {
      closeDialog(target.closest('dialog'));
      return;
    }
    // Clic en el fondo: el <dialog> no tiene padding, así que el objetivo es el propio <dialog>
    if (target instanceof HTMLDialogElement) closeDialog(target);
  });
}
