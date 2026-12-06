import { useEffect, useRef } from 'react';
import type { Translate } from '../../i18n/messages';

export type Outcome = { ok: boolean; message: string; details?: string };

/** Result of an operation the person started: discreet green for success, red for failure. */
export function OutcomeDialog({ outcome, t, onClose }: { outcome: Outcome | null; t: Translate; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (outcome && dialog && !dialog.open) dialog.showModal();
    else if (!outcome && dialog?.open) dialog.close();
  }, [outcome]);
  return <dialog ref={ref} className={`outcome-dialog ${outcome?.ok ? 'is-ok' : 'is-error'}`} aria-labelledby="outcome-title" aria-describedby="outcome-message" onCancel={event => { event.preventDefault(); onClose(); }}>
    {outcome && <>
      <header>
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d={outcome.ok ? 'm7.5 12.5 3 3 6-7' : 'm8.5 8.5 7 7m0-7-7 7'} /></svg>
        <h2 id="outcome-title">{t(outcome.ok ? 'outcomeOk' : 'outcomeError')}</h2>
      </header>
      <p id="outcome-message">{outcome.message}</p>
      {outcome.details && <details><summary>{t('retryDetails')}</summary><pre>{outcome.details}</pre></details>}
      <div className="dialog-actions"><button type="button" className="dialog-cancel" autoFocus onClick={onClose}>{t('close')}</button></div>
    </>}
  </dialog>;
}
