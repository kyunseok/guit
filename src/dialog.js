export function initializeDialogDismiss(dialog) {
  let backdropPressed = false;
  const reset = () => { backdropPressed = false; };
  function outside(event) {
    const rect = dialog.getBoundingClientRect();
    return event.target === dialog && (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom);
  }
  dialog.addEventListener('pointerdown', event => {
    backdropPressed = event.button === 0 && outside(event);
  });
  dialog.addEventListener('pointercancel', reset);
  dialog.addEventListener('close', reset);
  dialog.addEventListener('click', event => {
    const dismiss = backdropPressed && outside(event);
    reset();
    if (dialog.open && dismiss) dialog.close();
  });
}
