import { useCallback, useEffect, useRef, useState } from 'react';
import { invoke } from '../../platform/native';

export type LocalSeason = { year: number; importedAt: string | null; dataAt: string | null };
export type SyncProgress = { year: number; phase: string; offset: number };
export type CatalogState = 'loading' | 'remote' | 'fallback';

/** Local seasons, the remote catalog and synchronization, shared by Home and Data. */
export function useF1Seasons(desktop: boolean, catalogWanted: boolean) {
  const current = new Date().getFullYear();
  const [local, setLocal] = useState<LocalSeason[]>([]);
  const [localLoaded, setLocalLoaded] = useState(false);
  const [localError, setLocalError] = useState('');
  const [years, setYears] = useState<number[]>(() => Array.from({ length: Math.max(0, Math.min(current, 2100) - 1949) }, (_, i) => 1950 + i));
  const [catalogState, setCatalogState] = useState<CatalogState>('loading');
  const [progress, setProgress] = useState<SyncProgress | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState('');
  const [lastSynced, setLastSynced] = useState<number | null>(null);
  const [revision, setRevision] = useState(0);
  const wasRunning = useRef(false);
  const refresh = useCallback(() => setRevision(n => n + 1), []);

  useEffect(() => {
    if (!desktop) return;
    let alive = true;
    invoke<LocalSeason[]>('f1_local_seasons').then((data) => { if (alive) { setLocal(data); setLocalLoaded(true); setLocalError(''); } })
      .catch((e: unknown) => { if (alive) { setLocalLoaded(false); setLocalError(String(e)); } });
    return () => { alive = false; };
  }, [desktop, revision]);
  useEffect(() => {
    if (!desktop) { setCatalogState('fallback'); return; }
    if (!catalogWanted || catalogState === 'remote') return;
    let alive = true;
    invoke<number[]>('f1_remote_seasons').then((data) => { if (alive) { setYears(data); setCatalogState('remote'); } }).catch(() => { if (alive) setCatalogState('fallback'); });
    return () => { alive = false; };
  }, [desktop, catalogWanted]);
  useEffect(() => {
    if (!desktop) return;
    let alive = true;
    const poll = () => { void invoke<SyncProgress | null>('f1_sync_status').then((value) => { if (alive) { if (wasRunning.current && !value) setRevision((n) => n + 1); wasRunning.current = value !== null; setProgress(value); } }).catch((e: unknown) => { if (alive) setLocalError(String(e)); }); };
    poll();
    const timer = window.setInterval(poll, 1000);
    return () => { alive = false; window.clearInterval(timer); };
  }, [desktop]);

  const sync = useCallback(async (year: number) => {
    setSyncing(true); setSyncError(''); setLastSynced(null);
    try { await invoke('f1_sync', { year }); setLastSynced(year); return true; }
    catch (e: unknown) { setSyncError(String(e)); return false; }
    finally { setSyncing(false); setProgress(null); setRevision((n) => n + 1); }
  }, []);

  const imported = local.filter(item => item.importedAt);
  const options = Array.from(new Set([...years, ...local.map((item) => item.year)])).filter((y) => y >= 1950 && y <= 2100).sort((a, b) => b - a);
  return { local, imported, localLoaded, localError, setLocalError, options, catalogState, progress, syncing, busy: syncing || progress !== null, syncError, setSyncError, lastSynced, sync, refresh, revision };
}
export type F1Seasons = ReturnType<typeof useF1Seasons>;

export function phaseKey(phase: string | undefined) {
  return phase === 'races' ? 'phaseRaces' : phase === 'results' ? 'phaseResults' : phase === 'sprint' ? 'phaseSprint' : phase === 'standings' ? 'phaseStandings' : phase === 'saving' ? 'phaseSaving' : 'phaseStarting';
}
