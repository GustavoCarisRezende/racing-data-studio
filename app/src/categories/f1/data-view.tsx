import { useEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import type { Locale, MessageKey, Translate } from '../../i18n/messages';
import type { TutorialBridge } from '../../onboarding';
import { formatTimestamp, formatTimestampUtc } from './dates';
import { snapshotErrorMessageKey } from './snapshot-errors';
import { SnapshotActions } from './snapshot-actions';
import { SyncYearPicker } from './sync-year-picker';
import { phaseKey } from './use-f1-seasons';
import type { F1Seasons } from './use-f1-seasons';

type Snapshot = { id: number; name?: string | null; displayName?: string | null; isActive: boolean; canDelete?: boolean; deleteReason?: string | null; importedAt: string; dataAt: string };
type SnapshotDependent = { id: string; revision: string; title: string };
const linux = typeof navigator !== 'undefined' && /linux/i.test(navigator.userAgent) && !/android/i.test(navigator.userAgent);

/** Everything about local data in one place: import, seasons, versions, backup and source. */
export function DataView({ t, locale, seasons, year, onYearChange, tutorial }: { t: Translate; locale: Locale; seasons: F1Seasons; year: number; onYearChange: (year: number) => void; tutorial?: TutorialBridge }) {
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const [errorKind, setErrorKind] = useState<'restore' | 'copy' | 'activate'>('activate');
  const [copied, setCopied] = useState<number | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Snapshot | null>(null);
  const [dependents, setDependents] = useState<SnapshotDependent[] | null>(null);
  const [pendingRestore, setPendingRestore] = useState<Snapshot | null>(null);
  const [renaming, setRenaming] = useState<number | null>(null);
  const [snapshotName, setSnapshotName] = useState('');
  const [snapshotError, setSnapshotError] = useState<{ snapshotId: number; operation: 'rename' | 'delete'; message: MessageKey } | null>(null);
  const [backupNotice, setBackupNotice] = useState<'backupSaved' | 'backupRestored' | null>(null);
  const [backupError, setBackupError] = useState('');
  const [revision, setRevision] = useState(0);
  const deleteDialog = useRef<HTMLDialogElement>(null);
  const backupDialog = useRef<HTMLDialogElement>(null);
  const backupCancel = useRef<HTMLButtonElement>(null);
  const selected = seasons.local.find((item) => item.year === year);
  const imported = Boolean(selected?.importedAt);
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
  const run = async (kind: 'restore' | 'copy' | 'activate', action: () => Promise<void>) => {
    setWorking(true); setError(''); setErrorKind(kind);
    try { await action(); } catch (e: unknown) { setError(String(e)); } finally { setWorking(false); }
  };
  const restore = (id: number) => run('restore', async () => { await invoke('f1_restore_snapshot', { year, id }); setPendingRestore(null); after(); });
  const activate = (snapshot: Snapshot) => run('activate', async () => { try { await invoke('f1_snapshot_activate', { year, snapshotId: snapshot.id }); } finally { after(); } });
  const copyEvents = (id: number) => run('copy', async () => { setCopied(null); setCopied(await invoke<number>('f1_copy_snapshot_events', { year, id })); });
  async function renameSnapshot(snapshot: Snapshot) {
    const name = snapshotName.trim();
    if (!name) return;
    setWorking(true); setError(''); setSnapshotError(null);
    try { await invoke('f1_snapshot_rename', { year, snapshotId: snapshot.id, name }); setRenaming(null); setSnapshotName(''); setRevision((n) => n + 1); }
    catch (e: unknown) { setSnapshotError({ snapshotId: snapshot.id, operation: 'rename', message: snapshotErrorMessageKey(e, 'rename') }); }
    finally { setWorking(false); }
  }
  async function deleteSnapshot() {
    if (!pendingDelete || !dependents) return;
    setWorking(true); setError(''); setSnapshotError(null);
    try { await invoke('f1_snapshot_delete', { year, snapshotId: pendingDelete.id, confirmed: dependents }); setPendingDelete(null); after(); }
    catch (e: unknown) {
      const message = snapshotErrorMessageKey(e, 'delete');
      setSnapshotError({ snapshotId: pendingDelete.id, operation: 'delete', message });
      if (message === 'snapshotDependentsChanged') { setDependents(null); setPendingDelete({ ...pendingDelete }); }
    } finally { setWorking(false); }
  }
  async function backupDatabase(restoreBackup: boolean) {
    backupDialog.current?.close();
    setWorking(true); setBackupNotice(null); setBackupError('');
    try {
      if (await invoke<boolean>('f1_backup_database', { restore: restoreBackup })) {
        setBackupNotice(restoreBackup ? 'backupRestored' : 'backupSaved');
        if (restoreBackup) { setSnapshots([]); after(); }
      }
    } catch (e: unknown) { setBackupError(String(e)); }
    finally { setWorking(false); }
  }
  function selectYear(next: number) {
    setCopied(null); setSnapshotError(null); setRenaming(null); setSnapshotName(''); setError('');
    onYearChange(next);
  }
  // The backend's automatic names ("Snapshot #3") are shown in the user's language.
  const versionName = (snapshot: Snapshot) => { const name = snapshot.displayName || snapshot.name || `#${snapshot.id}`; const auto = /^(?:Snapshot )?#(\d+)$/.exec(name); return auto ? `${t('versionLabel')} #${auto[1]}` : name; };
  const deleteReasonText = (reason?: string | null) => reason === 'ACTIVE_SNAPSHOT' ? t('activeCannotDelete') : reason === 'PINNED_BY_ANALYSIS' ? t('pinnedCannotDelete') : reason === 'REFERENCE_CHECK_FAILED' ? t('deleteCheckFailed') : t('deleteSnapshot');
  const progress = seasons.progress;
  const progressText = progress ? `${t(seasons.imported.some(s => s.year === progress.year) ? 'updating' : 'importing')} ${progress.year}: ${t(phaseKey(progress.phase))}…` : seasons.syncing ? t('loading') : '';

  return <section className="f1-data" aria-label={t('f1Data')}>
    <div className="f1-data-grid">
      <article className="f1-card f1-data-import">
        <h2>{t('dataImportTitle')}</h2>
        <p className="f1-muted">{t('dataImportHelp')}</p>
        {seasons.catalogState === 'loading' && <p role="status">{t('catalog')}</p>}
        {seasons.catalogState === 'fallback' && <p role="status" className="f1-muted">{t('fallbackNotice')}</p>}
        <div className="season-controls">
          <SyncYearPicker years={seasons.options} importedYears={importedYears} localLoaded={seasons.localLoaded} year={year} disabled={active} pending={active} imported={imported} t={t}
            onImport={() => void seasons.sync(year).then(ok => { if (ok && tutorial?.step === 'data-content') tutorial.onStep('events-tab'); })}
            onSelect={(selectedYear) => { if (selectedYear !== year) selectYear(selectedYear); }} />
        </div>
        {progressText && <p className="f1-progress" aria-live="polite">{progressText}</p>}
        {!progressText && seasons.lastSynced !== null && <p className="f1-success" role="status">{t('syncDone')} {seasons.lastSynced}</p>}
        {seasons.syncError && <div className="sync-error" role="alert"><strong>{t('syncError')}</strong><details><summary>{t('retryDetails')}</summary><pre>{seasons.syncError}</pre></details></div>}
        <p className="f1-muted">{t('futureNotice')}</p>
      </article>
      <article className="f1-card f1-data-seasons">
        <h2>{t('homeSeasonsTitle')}</h2>
        {!seasons.localLoaded ? <p role="status">{t('loading')}</p> : seasons.imported.length === 0 ? <p className="f1-muted">{t('noSeasonsYet')}</p> :
          <table className="f1-season-table"><thead><tr><th>{t('season')}</th><th>{t('lastImport')}</th><th><span className="sr-only">{t('moreActions')}</span></th></tr></thead>
            <tbody>{[...seasons.imported].sort((a, b) => b.year - a.year).map(season => <tr key={season.year} aria-current={season.year === year ? 'true' : undefined}>
              <td><strong>{season.year}</strong></td><td>{formatTimestamp(season.importedAt, locale)}</td>
              <td className="f1-row-actions"><button type="button" disabled={active} onClick={() => void seasons.sync(season.year)}>{t('updateSeason')}</button><button type="button" aria-pressed={season.year === year} onClick={() => selectYear(season.year)}>{t('versionsButton')}</button></td>
            </tr>)}</tbody></table>}
      </article>
      <article className="f1-card f1-data-versions">
        <h2>{t('dataVersionsTitle')} {year}</h2>
        <p className="f1-muted">{t('dataVersionsHelp')}</p>
        {error && <div className="sync-error" role="alert"><strong>{t(errorKind === 'restore' ? 'restoreError' : errorKind === 'activate' ? 'activateError' : 'copyError')}</strong><details><summary>{t('retryDetails')}</summary><pre>{error}</pre></details></div>}
        {copied !== null && <p role="status">{t('copySuccess')} {copied}</p>}
        {!imported ? <p>{t('noLocal')}</p> : snapshots.length === 0 ? <p>{t('noSnapshots')}</p> : <ul className="snapshot-list">{snapshots.map((snapshot) => <li key={snapshot.id} className={snapshot.isActive ? 'is-active' : undefined}>
          <div className="snapshot-info">
            <strong>{versionName(snapshot)}</strong>
            {snapshot.isActive && <span className="snapshot-active">{t('activeSnapshot')}</span>}
            <span>{formatTimestamp(snapshot.importedAt, locale)}{snapshot.dataAt !== snapshot.importedAt ? ` · ${t('sourceDataAt')}: ${formatTimestampUtc(snapshot.dataAt, locale)}` : ''}{snapshot.deleteReason && snapshot.deleteReason !== 'ACTIVE_SNAPSHOT' ? ` · ${deleteReasonText(snapshot.deleteReason)}` : ''}</span>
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
        {backupNotice && <p role="status">{t(backupNotice)}</p>}
        {backupError && <div className="sync-error" role="alert">{t('backupError')} <details><summary>{t('retryDetails')}</summary><pre>{backupError}</pre></details></div>}
      </article>
      <article className="f1-card f1-data-source" data-tutorial-target="f1-source">
        <h2>{t('dataSource')}</h2>
        <p>{t('sourceNotice')}</p>
        <p className="f1-muted">{t('sourceDetail')}</p>
        <p><a href="https://github.com/jolpica/jolpica-f1/blob/main/TERMS.md" target="_blank" rel="noreferrer">{t('sourceTerms')}</a></p>
      </article>
    </div>
    <dialog ref={backupDialog} className="confirm-dialog" aria-labelledby="backup-restore-title">
      <h2 id="backup-restore-title">{t('backupRestore')}</h2>
      <p>{t('backupRestoreWarning')}</p>
      <div>
        <button className="danger" type="button" disabled={active} onClick={() => void backupDatabase(true)}>{t('backupRestore')}</button>
        <button ref={backupCancel} type="button" onClick={() => backupDialog.current?.close()}>{t('cancel')}</button>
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
      {pendingRestore && errorKind === 'restore' && error && <p className="snapshot-inline-error" role="alert">{t('restoreError')} {error}</p>}
      {snapshotError?.operation === 'delete' && snapshotError.snapshotId === pendingDelete?.id && <p className="snapshot-inline-error" role="alert">{t(snapshotError.message)}</p>}
      <div>
        <button className={pendingRestore ? '' : 'danger'} type="button" disabled={active || (!pendingRestore && !dependents)} onClick={() => pendingRestore ? void restore(pendingRestore.id) : void deleteSnapshot()}>{pendingRestore ? t('restore') : t('deleteSnapshot')}</button>
        <button type="button" disabled={active} onClick={() => { setSnapshotError(null); setPendingDelete(null); setPendingRestore(null); }}>{t('cancel')}</button>
      </div>
    </dialog>
  </section>;
}
