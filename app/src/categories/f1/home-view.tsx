import { useEffect, useMemo, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import type { AnalysisPreset } from '@rds/sandbox-contracts';
import type { Locale, Translate } from '../../i18n/messages';
import type { Details } from './explore';
import { formatDate, formatTimestamp } from './dates';
import { f1Presets } from './presets';
import { phaseKey } from './use-f1-seasons';
import type { F1Seasons } from './use-f1-seasons';

const localized = (text: { fallback: string; translations?: Record<string, string> }, locale: Locale) => text.translations?.[locale] ?? text.fallback;
const driverName = (driver?: { givenName?: string; familyName?: string; driverId?: string }) => [driver?.givenName, driver?.familyName].filter(Boolean).join(' ') || driver?.driverId || '—';

/** Season summary from local results: never official standings. */
export function summarizeSeason(details: Details, now = Date.now()) {
  const withResults = new Set(details.results.filter(r => r.type === 'results').map(r => r.round));
  const latestRound = [...withResults].sort((a, b) => Number(b) - Number(a))[0];
  const latest = latestRound ? details.calendar.find(e => e.round === latestRound) : undefined;
  const winner = latestRound ? details.results.find(r => r.round === latestRound && r.type === 'results' && (r.result.positionText === '1' || (r.result as { position?: string }).position === '1')) : undefined;
  const totals = new Map<string, { name: string; team: string; points: number }>();
  for (const row of details.results) {
    const id = row.result.Driver?.driverId ?? driverName(row.result.Driver);
    const entry = totals.get(id) ?? { name: driverName(row.result.Driver), team: row.result.Constructor?.name ?? '—', points: 0 };
    const points = Number(row.result.points ?? 0);
    entry.points += Number.isFinite(points) ? points : 0;
    entry.team = row.result.Constructor?.name ?? entry.team;
    totals.set(id, entry);
  }
  const leaders = [...totals.values()].sort((a, b) => b.points - a.points || a.name.localeCompare(b.name)).slice(0, 5);
  const missing = details.calendar.filter(event => { const date = Date.parse(`${event.date}T00:00:00Z`); return Number.isFinite(date) && date + 48 * 3600_000 < now && !withResults.has(event.round); }).length;
  return { events: details.calendar.length, eventsWithResults: withResults.size, latest, winner, leaders, missing };
}

export function HomeView({ t, locale, seasons, onNavigate, onOpenPreset, registerTarget }: { t: Translate; locale: Locale; seasons: F1Seasons; onNavigate: (section: 'analysis' | 'events' | 'data') => void; onOpenPreset: (preset: AnalysisPreset) => void; registerTarget?: (target: string, element: HTMLElement | null) => void }) {
  const current = new Date().getFullYear();
  const imported = [...seasons.imported].sort((a, b) => b.year - a.year);
  const latestYear = imported[0]?.year;
  const [details, setDetails] = useState<Details | null>(null);
  useEffect(() => {
    setDetails(null);
    if (latestYear === undefined) return;
    let alive = true;
    invoke<Details>('f1_season_details', { year: latestYear }).then(data => { if (alive) setDetails(data); }).catch(() => { /* Summary is optional; Events shows errors. */ });
    return () => { alive = false; };
  }, [latestYear, seasons.revision]);
  const summary = useMemo(() => details ? summarizeSeason(details) : null, [details]);
  const suggested = seasons.options.includes(current - 1) ? current - 1 : seasons.options[0] ?? current;
  const progress = seasons.progress;
  const progressText = progress ? `${t(seasons.imported.some(s => s.year === progress.year) ? 'updating' : 'importing')} ${progress.year}: ${t(phaseKey(progress.phase))}…` : seasons.syncing ? t('loading') : '';

  if (!seasons.localLoaded && !seasons.localError) return <p role="status">{t('loading')}</p>;
  if (!imported.length) return <section className="f1-home" aria-labelledby="f1-home-welcome">
    <div ref={element => registerTarget?.('f1-home', element)} className="f1-card f1-welcome">
      <h2 id="f1-home-welcome">{t('homeWelcomeTitle')}</h2>
      <p>{t('homeWelcomeText')}</p>
      <div className="f1-actions">
        <button className="f1-primary" type="button" data-tutorial-target="f1-home-import" disabled={seasons.busy || !seasons.localLoaded} onClick={() => void seasons.sync(suggested)}>{t('importSeasonYear')} {suggested}</button>
        <button type="button" className="f1-link-button" onClick={() => onNavigate('data')}>{t('homeOtherSeason')}</button>
      </div>
      {progressText && <p className="f1-progress" aria-live="polite">{progressText}</p>}
      {seasons.syncError && <div className="sync-error" role="alert"><strong>{t('syncError')}</strong><details><summary>{t('retryDetails')}</summary><pre>{seasons.syncError}</pre></details></div>}
    </div>
  </section>;
  return <section className="f1-home" aria-label={t('f1Home')}>
    {seasons.lastSynced !== null && <p className="f1-success" role="status">{t('syncDone')} {seasons.lastSynced}</p>}
    {progressText && <p className="f1-progress" aria-live="polite">{progressText}</p>}
    <div ref={element => registerTarget?.('f1-home', element)} className="f1-home-grid">
      <article className="f1-card f1-home-seasons">
        <h2>{t('homeSeasonsTitle')}</h2>
        <ul className="f1-season-chips">{imported.map(season => <li key={season.year}><strong>{season.year}</strong><span>{t('lastImport')}: {formatTimestamp(season.importedAt, locale)}</span></li>)}</ul>
        {summary && latestYear === current && summary.missing > 0 && <div className="f1-notice" role="status">{t('homeOutdated')} <button type="button" disabled={seasons.busy} onClick={() => void seasons.sync(latestYear)}>{t('homeUpdateNow')} {latestYear}</button></div>}
        <button type="button" className="f1-link-button" onClick={() => onNavigate('data')}>{t('homeManageData')} →</button>
      </article>
      <article className="f1-card f1-home-latest">
        <h2>{t('homeLatestTitle')} · {latestYear}</h2>
        {!summary ? <p role="status">{t('loading')}</p> : summary.latest ? <>
          <p className="f1-home-event"><span className="event-round">R{summary.latest.round}</span> <strong>{summary.latest.raceName}</strong></p>
          <p className="f1-muted">{summary.latest.Circuit?.circuitName ?? '—'} · {formatDate(summary.latest.date, locale)}</p>
          {summary.winner && <p>{t('homeWinner')}: <strong>{driverName(summary.winner.result.Driver)}</strong> <span className="f1-muted">({summary.winner.result.Constructor?.name ?? '—'})</span></p>}
          <p className="f1-muted">{summary.eventsWithResults}/{summary.events} {t('homeSeasonEvents')} {t('homeSeasonResults')}</p>
        </> : <p>{t('noResultsYet')}</p>}
        <button type="button" className="f1-link-button" onClick={() => onNavigate('events')}>{t('homeOpenEvents')} →</button>
      </article>
      <article className="f1-card f1-home-leaders">
        <h2>{t('homeLeadersTitle')} · {latestYear}</h2>
        {summary && summary.leaders.length > 0 ? <ol className="f1-leaders">{summary.leaders.map((leader, index) => <li key={leader.name}><span className="f1-rank">{index + 1}</span><span className="f1-leader-name"><strong>{leader.name}</strong><small>{leader.team}</small></span><span className="f1-points">{new Intl.NumberFormat(locale).format(leader.points)}</span></li>)}</ol> : <p className="f1-muted">{summary ? t('noResultsYet') : t('loading')}</p>}
        <p className="f1-muted">{t('homeLeadersNote')}</p>
      </article>
      <article className="f1-card f1-home-analyses">
        <h2>{t('homeAnalysesTitle')}</h2>
        <div className="f1-preset-links">{f1Presets.slice(0, 6).map(preset => <button key={preset.id} type="button" onClick={() => onOpenPreset(preset)}><strong>{localized(preset.title, locale)}</strong><small>{localized(preset.description, locale)}</small></button>)}</div>
      </article>
    </div>
  </section>;
}
