import { useEffect, useRef } from 'react';
import type { Locale } from './i18n/messages';

const COPY: Record<Locale, { title: string; navigation: string; restart: string; proceed: string; restartTour: string; cancel: string }> = {
  'en-US': { title: 'Discard unsaved changes?', navigation: 'If you continue, you will lose the unsaved changes to this analysis.', restart: 'There are unsaved changes. Restarting the tour returns to the home screen.', proceed: 'Continue and discard', restartTour: 'Restart tour', cancel: 'Cancel' },
  'pt-BR': { title: 'Descartar alterações?', navigation: 'Se continuar, você perderá as alterações não salvas desta análise.', restart: 'Há alterações não salvas. Reiniciar o tour voltará para a tela inicial.', proceed: 'Continuar e descartar', restartTour: 'Reiniciar tour', cancel: 'Cancelar' },
};
export function RestartConfirmation({ open, locale, navigation = false, onCancel, onConfirm }: {
  open: boolean; locale: Locale; navigation?: boolean; onCancel: () => void; onConfirm: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const copy = COPY[locale];
  useEffect(() => {
    const dialog = ref.current;
    if (open && dialog && !dialog.open) {
      dialog.showModal();
      cancelRef.current?.focus();
    }
    else if (!open && dialog?.open) dialog.close();
  }, [open]);
  return <dialog ref={ref} className="restart-dialog" aria-labelledby="restart-title" onCancel={(event) => { event.preventDefault(); onCancel(); }}>
    <h2 id="restart-title">{copy.title}</h2>
    <p>{navigation ? copy.navigation : copy.restart}</p>
    <div className="dialog-actions">
      <button ref={cancelRef} className="dialog-cancel" type="button" onClick={onCancel}>{copy.cancel}</button>
      <button className="dialog-confirm" type="button" onClick={() => { ref.current?.close(); onConfirm(); }}>{navigation ? copy.proceed : copy.restartTour}</button>
    </div>
  </dialog>;
}
