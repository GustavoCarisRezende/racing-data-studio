import { useEffect, useRef, useState } from 'react';
import { invoke } from '../../platform/native';
import type { Locale, MessageKey, Translate } from '../../i18n/messages';
import type { TutorialBridge } from '../../onboarding';
import { formatMinute, formatTimestampUtc } from './dates';
import { snapshotErrorMessageKey } from './snapshot-errors';
import { OutcomeDialog, type Outcome } from './outcome-dialog';
import { SnapshotActions } from './snapshot-actions';
import { SyncYearPicker } from './sync-year-picker';
import { phaseKey } from './use-f1-seasons';
import type { F1Seasons } from './use-f1-seasons';

type Snapshot = { id: number; name?: string | null; displayName?: string | null; isActive: boolean; canDelete?: boolean; deleteReason?: string | null; importedAt: string; dataAt: string };
type SnapshotDependent = { id: string; revision: string; title: string };
const linux = typeof navigator !== 'undefined' && /linux/i.test(navigator.userAgent) && !/android/i.test(navigator.userAgent);

const backupErrorKey = (error: unknown): MessageKey => /BACKUP_INCOMPATIBLE/.test(String(error)) ? 'backupIncompatible' : /BACKUP_(CORRUPT|INVALID_ARCHIVE)/.test(String(error)) ? 'backupCorrupt' : 'backupError';

/** Local data in one place: seasons on the left, the chosen season on the right, backup and source below. */
export function DataView({ t, locale, seasons, year: requestedYear, onYearChange, tutorial }: { t: Translate; locale: Locale; seasons: F1Seasons; year: number; onYearChange: (year: number) => void; tutorial?: TutorialBridge }) {
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const [working, setWorking] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [importChoice, setImportChoice] = useState<number | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Snapshot | null>(null);
  const [dependents, setDependents] = useState<SnapshotDependent[] | null>(null);
  const [pendingRestore, setPendingRestore] = useState<Snapshot | null>(null);
  const [renaming, setRenaming] = useState<number | null>(null);
  const [snapshotName, setSnapshotName] = useState('');
  const [snapshotError, setSnapshotError] = useState<{ snapshotId: number; operation: 'rename' | 'delete'; message: MessageKey } | null>(null);
  const [revision, setRevision] = useState(0);
  const deleteDialog = useRef<HTMLDialogElement>(null);
  const backupDialog = useRef<HTMLDialogElement>(null);
  const backupCancel = useRef<HTMLButtonElement>(null);
  const importedSeasons = [...seasons.imported].sort((a, b) => b.year - a.year);
  const selected = importedSeasons.find((item) => item.year === requestedYear) ?? importedSeasons[0];
  const year = selected?.year ?? requestedYear;
  const imported = Boolean(selected);
  // What to import is independent from the season being viewed; suggest the newest one still missing.
  const current = new Date().getFullYear();
  const importYear = importChoice ?? seasons.options.find((item) => item <= current && !importedSeasons.some((season) => season.year === item)) ?? year;
  const active = working || seasons.busy;
  const importedYears = seasons.localLoaded ? seasons.imported.map((item) => item.year) : null;

  useEffect(() => {
    const dialog = deleteDialog.current;
    if ((pendingDelete || pendingRestore) && dialog && !dialog.open) dialog.showModal();
    else if (!pendingDelete && !pendingRestore && dialog?.open) dialog.close();
  }, [pendingDelete, pendingRestore]);
  useEffect(() => {
    if (!pendingDelete) return;
    let alive = true;
    invoke<SnapshotDependent[]>('f1_snapshot_dependents', { year, snapshotId: pendingDelete.id }).then((items) => { if (alive) setDependents(items); })
      .catch((e: unknown) => { if (alive) setSnapshotError({ snapshotId: pendingDelete.id, operation: 'delete', message: snapshotErrorMessageKey(e, 'delete') }); });
    return () => { alive = false; };
  }, [year, pendingDelete]);
  useEffect(() => {
    setSnapshots([]);
    if (!imported) return;
    let alive = true;
    invoke<Snapshot[]>('f1_snapshots', { year }).then((items) => { if (alive) setSnapshots(items); }).catch((e: unknown) => { if (alive) seasons.setLocalError(String(e)); });
    return () => { alive = false; };
  }, [year, imported, revision, seasons.revision]);
  const after = () => { setRevision((n) => n + 1); seasons.refresh(); };
  const succeed = (message: string) => setOutcome({ ok: true, message });
  const fail = (message: string, e?: unknown) => setOutcome({ ok: false, message, ...(e === undefined ? {} : { details: String(e) }) });
  async function run(action: () => Promise<string | null>, failure: (e: unknown) => MessageKey) {
    setWorking(true);
    try { const message = await action(); if (message !== null) succeed(message); }
    catch (e: unknown) { fail(t(failure(e)), e); }
    finally { setWorking(false); }
  }
  async function sync(target: number) {
    const known = importedSeasons.some((item) => item.year === target);
    const ok = await seasons.sync(target);
    if (ok) { setImportChoice(null); selectYear(target); }
    // The tour explains this step itself; a modal would cover it.
    if (tutorial?.step) { if (ok && tutorial.step === 'data-content') tutorial.onStep('events-tab'); return; }
    if (ok) succeed(`${t(known ? 'syncUpdated' : 'syncDone')} ${target}`); else fail(t('syncError'));
  }
  const restore = (id: number) => { setPendingRestore(null); return run(async () => { await invoke('f1_restore_snapshot', { year, id }); after(); return t('restoreDone'); }, () => 'restoreError'); };
  const activate = (snapshot: Snapshot) => run(async () => { try { await invoke('f1_snapshot_activate', { year, snapshotId: snapshot.id }); } finally { after(); } return `${t('activateDone')} ${versionName(snapshot)}`; }, () => 'activateError');
  const copyEvents = (id: number) => run(async () => `${t('copySuccess')} ${await invoke<number>('f1_copy_snapshot_events', { year, id })}`, () => 'copyError');
  async function renameSnapshot(snapshot: Snapshot) {
    const name = snapshotName.trim();
    if (!name) return;
    setSnapshotError(null);
    await run(async () => { await invoke('f1_snapshot_rename', { year, snapshotId: snapshot.id, name }); setRenaming(null); setSnapshotName(''); setRevision((n) => n + 1); return `${t('renameDone')} ${name}`; },
      (e) => { const message = snapshotErrorMessageKey(e, 'rename'); setSnapshotError({ snapshotId: snapshot.id, operation: 'rename', message }); return message; });
  }
  async function deleteSnapshot() {
    if (!pendingDelete || !dependents) return;
    setWorking(true); setSnapshotError(null);
    try { await invoke('f1_snapshot_delete', { year, snapshotId: pendingDelete.id, confirmed: dependents }); const name = versionName(pendingDelete); setPendingDelete(null); after(); succeed(`${t('deleteDone')} ${name}`); }
    catch (e: unknown) {
      const message = snapshotErrorMessageKey(e, 'delete');
      // A changed list needs a new confirmation in the same dialog; anything else ends the operation.
      if (message === 'snapshotDependentsChanged') { setSnapshotError({ snapshotId: pendingDelete.id, operation: 'delete', message }); setDependents(null); setPendingDelete({ ...pendingDelete }); }
      else { setPendingDelete(null); fail(t(message), e); }
    } finally { setWorking(false); }
  }
  async function backupDatabase(restoreBackup: boolean) {
    backupDialog.current?.close();
    await run(async () => {
      if (!await invoke<boolean>('f1_backup_database', { restore: restoreBackup })) return null;
      if (restoreBackup) { setSnapshots([]); after(); }
      return t(restoreBackup ? 'backupRestored' : 'backupSaved');
    }, backupErrorKey);
  }
  function selectYear(next: number) {
    setSnapshotError(null); setRenaming(null); setSnapshotName('');
    onYearChange(next);
  }
  // The backend's automatic names ("Snapshot #3") are shown in the user's language.
  const versionName = (snapshot: Snapshot) => { const name = snapshot.displayName || snapshot.name || `#${snapshot.id}`; const auto = /^(?:Snapshot )?#(\d+)$/.exec(name); return auto ? `${t('versionLabel')} #${auto[1]}` : name; };
  const deleteReasonText = (reason?: string | null) => reason === 'ACTIVE_SNAPSHOT' ? t('activeCannotDelete') : reason === 'PINNED_BY_ANALYSIS' ? t('pinnedCannotDelete') : reason === 'REFERENCE_CHECK_FAILED' ? t('deleteCheckFailed') : t('deleteSnapshot');
  const progress = seasons.progress;
  const progressText = progress ? `${t(seasons.imported.some(s => s.year === progress.year) ? 'updating' : 'importing')} ${progress.year}: ${t(phaseKey(progress.phase))}…` : seasons.syncing ? t('loading') : '';

  return <section className="f1-data" aria-label={t('f1Data')}>
    <div className="f1-data-grid">
      <article className="f1-card f1-data-seasons">
        <h2>{t('seasons')}</h2>
        {!seasons.localLoaded ? <p role="status">{t('loading')}</p> : importedSeasons.length === 0 ? <p className="f1-muted">{t('noSeasonsYet')}</p> :
          <ul className="f1-season-list">{importedSeasons.map(season => <li key={season.year}><button type="button" aria-pressed={season.year === year} onClick={() => selectYear(season.year)}><strong>{season.year}</strong><small>{t('lastImport')}: {formatMinute(season.importedAt, locale)}</small></button></li>)}</ul>}
        <section className="f1-data-import" aria-labelledby="f1-import-title">
          <h3 id="f1-import-title">{t('dataImportOther')}</h3>
          {seasons.catalogState === 'loading' && <p role="status" className="f1-muted">{t('catalog')}</p>}
          {seasons.catalogState === 'fallback' && <p role="status" className="f1-muted">{t('fallbackNotice')}</p>}
          <div className="season-controls">
            <SyncYearPicker years={seasons.options} importedYears={importedYears} localLoaded={seasons.localLoaded} year={importYear} disabled={active} pending={active} imported={importedSeasons.some((item) => item.year === importYear)} t={t}
              onImport={() => void sync(importYear)} onSelect={setImportChoice} />
          </div>
          {!imported && progressText && <p className="f1-progress" aria-live="polite">{progressText}</p>}
          {tutorial?.step && seasons.syncError && <div className="sync-error" role="alert"><strong>{t('syncError')}</strong><details><summary>{t('retryDetails')}</summary><pre>{seasons.syncError}</pre></details></div>}
          <p className="f1-muted">{t('dataImportHelp')}</p>
        </section>
      </article>
      <article className="f1-card f1-data-versions">
        <header className="f1-data-head">
          <h2>{t('season')}{imported ? ` ${year}` : ''}</h2>
          {imported && <button type="button" className="f1-home-update" disabled={active} onClick={() => void sync(year)}>{t('homeUpdateNow')}</button>}
        </header>
        {imported && progressText && <p className="f1-progress" aria-live="polite">{progressText}</p>}
        {imported && <><h3>{t('dataVersionsTitle')}</h3><p className="f1-muted">{t('dataVersionsHelp')}</p></>}
        {!imported ? <p className="f1-muted">{t('dataNoSelection')}</p> : snapshots.length === 0 ? <p>{t('noSnapshots')}</p> : <ul className="snapshot-list">{snapshots.map((snapshot) => <li key={snapshot.id} className={snapshot.isActive ? 'is-active' : undefined}>
          <div className="snapshot-info">
            <strong>{versionName(snapshot)}</strong>
            {snapshot.isActive && <span className="snapshot-active">{t('activeSnapshot')}</span>}
            <span>{formatMinute(snapshot.importedAt, locale)}{snapshot.dataAt !== snapshot.importedAt ? ` · ${t('sourceDataAt')}: ${formatTimestampUtc(snapshot.dataAt, locale)}` : ''}{snapshot.deleteReason && snapshot.deleteReason !== 'ACTIVE_SNAPSHOT' ? ` · ${deleteReasonText(snapshot.deleteReason)}` : ''}</span>
          </div>
          <SnapshotActions snapshot={snapshot} active={active} renaming={renaming === snapshot.id} snapshotName={snapshotName} snapshotError={snapshotError} t={t} deleteReasonText={deleteReasonText} showCopyEvents={linux}
            onRename={() => { setSnapshotError(null); setRenaming(snapshot.id); setSnapshotName(snapshot.displayName || snapshot.name || ''); }}
            onNameChange={(value) => { setSnapshotName(value); if (snapshotError?.snapshotId === snapshot.id && snapshotError.operation === 'rename') setSnapshotError(null); }}
            onCancelRename={() => { setRenaming(null); setSnapshotName(''); setSnapshotError(null); }}
            onSaveRename={(event) => { event.preventDefault(); void renameSnapshot(snapshot); }}
            onCopyEvents={() => void copyEvents(snapshot.id)} onRestore={() => setPendingRestore(snapshot)}
            onActivate={() => void activate(snapshot)}
            onDelete={() => { setSnapshotError(null); setDependents(null); setPendingDelete(snapshot); }} />
        </li>)}</ul>}
      </article>
      <article className="f1-card f1-data-backup">
        <h2>{t('dataBackupTitle')}</h2>
        <p className="f1-muted">{t('dataBackupHelp')}</p>
        <div className="snapshot-actions f1-actions">
          <button type="button" disabled={active} onClick={() => void backupDatabase(false)}>{t('backupCreate')}</button>
          <button type="button" disabled={active} onClick={() => { backupDialog.current?.showModal(); backupCancel.current?.focus(); }}>{t('backupRestore')}</button>
        </div>
      </article>
      <article className="f1-card f1-data-source" data-tutorial-target="f1-source">
        <h2>{t('dataSource')}</h2>
        <p className="f1-muted">{t('sourceNotice')}</p>
        <p><a href="https://github.com/jolpica/jolpica-f1/blob/main/TERMS.md" target="_blank" rel="noreferrer">{t('sourceTerms')}</a></p>
      </article>
    </div>
    <dialog ref={backupDialog} className="confirm-dialog" aria-labelledby="backup-restore-title">
      <h2 id="backup-restore-title">{t('backupRestore')}</h2>
      <p>{t('backupRestoreWarning')}</p>
      <div className="dialog-actions">
        <button ref={backupCancel} className="dialog-cancel" type="button" onClick={() => backupDialog.current?.close()}>{t('cancel')}</button>
        <button className="dialog-confirm" type="button" disabled={active} onClick={() => void backupDatabase(true)}>{t('backupRestore')}</button>
      </div>
    </dialog>
    <dialog ref={deleteDialog} className="confirm-dialog" aria-labelledby="snapshot-confirm-title" onCancel={(event) => { event.preventDefault(); if (!active) { setSnapshotError(null); setPendingDelete(null); setPendingRestore(null); } }}>
      <h2 id="snapshot-confirm-title">{pendingRestore ? t('restore') : t('deleteSnapshot')}</h2>
      <p>{pendingRestore ? t('restoreConfirm') : t('deleteSnapshotConfirm')}</p>
      {pendingDelete && dependents === null && !snapshotError && <p role="status">{t('loading')}</p>}
      {pendingDelete && Boolean(dependents?.length) && <>
        <p>{t('snapshotDeleteDependents')}</p>
        <ul>{dependents?.map(({ id, title }) => <li key={id}>{title}</li>)}</ul>
      </>}
      {snapshotError?.operation === 'delete' && snapshotError.snapshotId === pendingDelete?.id && <p className="snapshot-inline-error" role="alert">{t(snapshotError.message)}</p>}
      <div className="dialog-actions">
        <button className="dialog-cancel" type="button" disabled={active} onClick={() => { setSnapshotError(null); setPendingDelete(null); setPendingRestore(null); }}>{t('cancel')}</button>
        <button className="dialog-confirm" type="button" disabled={active || (!pendingRestore && !dependents)} onClick={() => pendingRestore ? void restore(pendingRestore.id) : void deleteSnapshot()}>{pendingRestore ? t('restore') : t('deleteSnapshot')}</button>
      </div>
    </dialog>
    <OutcomeDialog outcome={outcome} t={t} onClose={() => setOutcome(null)} />
  </section>;
}
