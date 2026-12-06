import { useEffect, useMemo, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import type { AnalysisPreset } from '@rds/sandbox-contracts';
import { Icon } from '@rds/sandbox-react/icons';
import type { Locale, Translate } from '../../i18n/messages';
import type { Details, Race, ResultRow, WeekendSession } from './explore';
import { formatDate, formatTimestamp } from './dates';
import { f1Presets } from './presets';
import { teamColor } from './team-colors';
import { phaseKey } from './use-f1-seasons';
import type { F1Seasons } from './use-f1-seasons';

/** The constructors' championship started in 1958. */
const FIRST_TEAM_SEASON = 1958;
const localized = (text: { fallback: string; translations?: Record<string, string> }, locale: Locale) => text.translations?.[locale] ?? text.fallback;
const driverName = (driver?: { givenName?: string; familyName?: string; driverId?: string }) => [driver?.givenName, driver?.familyName].filter(Boolean).join(' ') || driver?.driverId || '—';
const pointsOf = (value?: string) => { const points = Number(value ?? 0); return Number.isFinite(points) ? points : 0; };

const pad = (value: number) => String(value).padStart(2, '0');
const localDay = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const instant = (date?: string, time?: string | null) => { const value = date && time ? new Date(`${date}T${time}`) : null; return value && Number.isFinite(value.getTime()) ? value : null; };
/** Day of the race on this computer; the published date when the source has no time. */
const raceDay = (event: Race) => { const start = instant(event.date, event.time); return start ? localDay(start) : event.date; };
const weekend: [WeekendSession, 'homePractice1' | 'homePractice2' | 'homePractice3' | 'homeSprintQualifying' | 'sprint' | 'homeQualifying'][] = [
  ['FirstPractice', 'homePractice1'], ['SecondPractice', 'homePractice2'], ['ThirdPractice', 'homePractice3'],
  ['SprintQualifying', 'homeSprintQualifying'], ['SprintShootout', 'homeSprintQualifying'], ['Sprint', 'sprint'], ['Qualifying', 'homeQualifying'],
];
/** "Australian Grand Prix" → "Australian", so the stage fits in a small cell. */
export const stageName = (raceName: string) => raceName.replace(/^Grande Prêmio (d[aeo]s? )?|\s*\bGrand Prix\b/i, '').trim() || raceName;

export type StandingRow = { id: string; position: string; name: string; team: string; teamId: string; wins: number; points: number };

/** Season summary from local results. `drivers` and `teams` are sums, used only when official standings are missing. */
export function summarizeSeason(details: Details, now = Date.now()) {
  const races = details.results.filter(r => r.type === 'results');
  const withResults = new Set(races.map(r => r.round));
  const classified = (round: string, position: string) => races.filter(r => r.round === round && r.result.positionText === position);
  const calendar = [...details.calendar].sort((a, b) => Number(a.round) - Number(b.round));
  const latest = calendar.filter(e => withResults.has(e.round)).at(-1);
  const topTen = latest ? Array.from({ length: 10 }, (_, i) => String(i + 1)).flatMap(position => classified(latest.round, position)).slice(0, 10) : [];
  /** Drivers with the highest count of matching race results; several names on a tie. */
  const most = (matches: (result: ResultRow['result']) => boolean) => {
    const counts = new Map<string, number>();
    for (const row of races) if (matches(row.result)) { const name = driverName(row.result.Driver); counts.set(name, (counts.get(name) ?? 0) + 1); }
    const count = Math.max(0, ...counts.values());
    return { count, names: [...counts].filter(entry => entry[1] === count).map(entry => entry[0]) };
  };
  const total = (key: (row: ResultRow) => { id: string; name: string }) => {
    const totals = new Map<string, StandingRow>();
    for (const row of details.results) {
      const { id, name } = key(row);
      const entry = totals.get(id) ?? { id, position: '', name, team: '—', teamId: '', wins: 0, points: 0 };
      entry.points += pointsOf(row.result.points);
      if (row.type === 'results' && row.result.positionText === '1') entry.wins += 1;
      entry.team = row.result.Constructor?.name ?? entry.team;
      entry.teamId = row.result.Constructor?.constructorId ?? entry.teamId;
      totals.set(id, entry);
    }
    return [...totals.values()].sort((a, b) => b.points - a.points || b.wins - a.wins || a.name.localeCompare(b.name)).map((entry, index) => ({ ...entry, position: String(index + 1) }));
  };
  const today = localDay(new Date(now));
  const pending = calendar.filter(event => !withResults.has(event.round));
  return {
    events: calendar.length, eventsWithResults: withResults.size, latest, topTen,
    next: pending.find(event => raceDay(event) >= today),
    awaiting: pending.filter(event => raceDay(event) < today).at(-1),
    daysUntil: (event: Race) => Math.round((Date.parse(`${raceDay(event)}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000),
    highlights: {
      wins: most(result => result.positionText === '1'), podiums: most(result => ['1', '2', '3'].includes(result.positionText ?? '')), firstOnGrid: most(result => result.grid === '1'),
      winners: new Set(races.filter(r => r.result.positionText === '1').map(r => r.result.Driver?.driverId ?? driverName(r.result.Driver))).size,
    },
    finished: calendar.length > 0 && calendar.every(event => withResults.has(event.round)),
    rounds: calendar.map(event => ({ event, winner: classified(event.round, '1')[0]?.result })),
    drivers: total(row => { const name = driverName(row.result.Driver); return { id: row.result.Driver?.driverId ?? name, name }; }),
    teams: total(row => { const name = row.result.Constructor?.name ?? '—'; return { id: row.result.Constructor?.constructorId ?? name, name }; }),
    missing: calendar.filter(event => { const time = Date.parse(`${event.date}T00:00:00Z`); return Number.isFinite(time) && time + 48 * 3600_000 < now && !withResults.has(event.round); }).length,
  };
}

/** Official standings published by the source, or null when this version has none. */
export function officialStandings(details: Details, kind: 'drivers' | 'teams'): { round: string; rows: StandingRow[] } | null {
  const table = kind === 'drivers' ? details.standings?.drivers : details.standings?.constructors;
  if (!table?.entries.length) return null;
  return { round: table.round, rows: table.entries.map(entry => {
    const team = kind === 'drivers' ? entry.Constructors?.at(-1) : entry.Constructor;
    const name = kind === 'drivers' ? driverName(entry.Driver) : team?.name ?? '—';
    const position = entry.positionText === 'D' ? 'DSQ' : !entry.positionText || entry.positionText === '-' ? '—' : entry.positionText;
    return { id: (kind === 'drivers' ? entry.Driver?.driverId : team?.constructorId) ?? name, position, name, team: team?.name ?? '—', teamId: team?.constructorId ?? '', wins: pointsOf(entry.wins), points: pointsOf(entry.points) };
  }) };
}

function TeamMark({ id }: { id?: string }) {
  return <span className="f1-team-mark" aria-hidden="true" style={{ background: teamColor(id ?? '') ?? '#5a6679' }} />;
}

function Facts({ items }: { items: [string, string, string?][] }) {
  return <dl className="f1-facts">{items.map(([label, value, title]) => <div key={label}><dt>{label}</dt><dd title={title ?? value}>{value}</dd></div>)}</dl>;
}

type HomeProps = {
  t: Translate; locale: Locale; seasons: F1Seasons; year: number; onYearChange: (year: number) => void;
  onNavigate: (section: 'analysis' | 'events' | 'data') => void; onOpenPreset: (preset: AnalysisPreset) => void; onOpenEvent: (year: number, round: string) => void;
  registerTarget?: (target: string, element: HTMLElement | null) => void;
};

export function HomeView({ t, locale, seasons, year: requestedYear, onYearChange, onNavigate, onOpenPreset, onOpenEvent, registerTarget }: HomeProps) {
  const current = new Date().getFullYear();
  const imported = [...seasons.imported].sort((a, b) => b.year - a.year);
  const season = imported.find(item => item.year === requestedYear) ?? imported[0];
  const year = season?.year;
  const [loaded, setLoaded] = useState<{ year: number; details: Details } | null>(null);
  const [failed, setFailed] = useState(false);
  const [view, setView] = useState<'drivers' | 'teams'>('drivers');
  useEffect(() => {
    setFailed(false);
    if (year === undefined) return;
    let alive = true;
    invoke<Details>('f1_season_details', { year }).then(details => { if (alive) setLoaded({ year, details }); }).catch(() => { if (alive) { setLoaded(null); setFailed(true); } });
    return () => { alive = false; };
  }, [year, seasons.revision]);
  // Keep the same season on screen while it refreshes; never show another season's data.
  const details = loaded && loaded.year === year ? loaded.details : null;
  const summary = useMemo(() => details ? summarizeSeason(details) : null, [details]);
  const suggested = seasons.options.includes(current - 1) ? current - 1 : seasons.options[0] ?? current;
  const progress = seasons.progress;
  const progressText = progress ? `${t(seasons.imported.some(s => s.year === progress.year) ? 'updating' : 'importing')} ${progress.year}: ${t(phaseKey(progress.phase))}…` : seasons.syncing ? t('loading') : '';
  const syncError = seasons.syncError && <div className="sync-error" role="alert"><strong>{t('syncError')}</strong><details><summary>{t('retryDetails')}</summary><pre>{seasons.syncError}</pre></details></div>;

  if (!seasons.localLoaded && !seasons.localError) return <p role="status">{t('loading')}</p>;
  if (!season || year === undefined) return <section className="f1-home" aria-labelledby="f1-home-welcome">
    <div ref={element => registerTarget?.('f1-home', element)} className="f1-card f1-welcome">
      <h2 id="f1-home-welcome">{t('homeWelcomeTitle')}</h2>
      <p>{t('homeWelcomeText')}</p>
      <div className="f1-actions">
        <button className="f1-primary" type="button" data-tutorial-target="f1-home-import" disabled={seasons.busy || !seasons.localLoaded} onClick={() => void seasons.sync(suggested)}>{t('importSeasonYear')} {suggested}</button>
        <button type="button" className="f1-link-button" onClick={() => onNavigate('data')}>{t('homeOtherSeason')}</button>
      </div>
      {progressText && <p className="f1-progress" aria-live="polite">{progressText}</p>}
      {syncError}
    </div>
  </section>;

  const number = new Intl.NumberFormat(locale);
  const hasTeams = year >= FIRST_TEAM_SEASON;
  const kind = hasTeams ? view : 'drivers';
  const official = details ? officialStandings(details, kind) : null;
  const rows = official?.rows ?? summary?.[kind] ?? [];
  const finalTable = summary?.finished && details ? officialStandings(details, 'drivers') : null;
  // The source may publish the last result before its standings: wait for the final table.
  const champion = finalTable?.round === summary?.latest?.round ? finalTable : null;
  // Without the final official table, show who scored the most and say so.
  const winner = champion?.rows[0] ?? summary?.drivers[0];
  const runnerUp = champion?.rows[1];
  const championTeam = summary?.finished && details ? officialStandings(details, 'teams') : null;
  const leaderText = ({ names, count }: { names: string[]; count: number }): [string, string] => [names.length ? `${names[0]}${names.length > 1 ? ` +${names.length - 1}` : ''} (${number.format(count)})` : '—', names.join(', ')];
  const sentence = (text: string) => text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);
  const sessionTime = (date?: string, time?: string | null) => { const start = instant(date, time); return start ? sentence(new Intl.DateTimeFormat(locale, { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(start)) : formatDate(date, locale); };
  const schedule = (event: Race): [string, string][] => [...weekend.flatMap(([key, label]): [string, string][] => event[key]?.date ? [[t(label), sessionTime(event[key].date, event[key].time)]] : []), [t('race'), sessionTime(event.date, event.time)]];
  const place = (event: Race) => [event.Circuit?.Location?.locality, event.Circuit?.Location?.country].filter(Boolean).join(', ');
  const placeholder = failed ? t('loadError') : t('loading');
  const openPreset = (preset: AnalysisPreset) => onOpenPreset({ ...preset, filters: [...(preset.filters ?? []), { fieldId: 'season', op: 'in', values: [String(year)] }] });
  return <section className="f1-home" aria-label={t('f1Home')}>
    <div ref={element => registerTarget?.('f1-home', element)} className="f1-home-grid">
      <article className="f1-card f1-standings" aria-labelledby="f1-standings-title">
        <header>
          <h2 id="f1-standings-title">{t('homeStandings')}</h2>
          <select aria-label={t('season')} value={year} onChange={event => onYearChange(Number(event.target.value))}>{imported.map(item => <option key={item.year} value={item.year}>{item.year}</option>)}</select>
          {hasTeams && <div className="f1-segmented" role="group" aria-label={t('homeStandings')}>{(['drivers', 'teams'] as const).map(item => <button key={item} type="button" aria-pressed={kind === item} onClick={() => setView(item)}>{t(item === 'drivers' ? 'homeDrivers' : 'homeTeams')}</button>)}</div>}
        </header>
        {!summary ? <p role="status" className="f1-muted">{placeholder}</p> : rows.length === 0 ? <p className="f1-muted">{t('homeNoResults')}</p> : <>
          <p className="f1-muted f1-standings-note">{official ? `${t('homeOfficial')} ${t('homeAfterRound')} R${official.round}` : t('homeLeadersNote')}</p>
          {!official && <button type="button" className="f1-link-button" disabled={seasons.busy} onClick={() => void seasons.sync(year)}>{t('homeGetOfficial')}</button>}
          <div className="f1-standings-scroll" tabIndex={0} role="region" aria-labelledby="f1-standings-title">
            <table>
              <thead><tr><th scope="col"><abbr title={t('position')}>#</abbr></th><th scope="col">{t(kind === 'drivers' ? 'driver' : 'constructor')}</th>{kind === 'drivers' && <th scope="col">{t('constructor')}</th>}<th scope="col"><abbr title={t('homeWins')}>{t('homeWinsShort')}</abbr></th><th scope="col"><abbr title={t('points')}>{t('homePointsShort')}</abbr></th></tr></thead>
              <tbody>{rows.map(row => <tr key={row.id}><td>{row.position}</td><th scope="row" title={row.name}><TeamMark id={row.teamId} />{row.name}</th>{kind === 'drivers' && <td title={row.team}>{row.team}</td>}<td>{row.wins || '–'}</td><td>{number.format(row.points)}</td></tr>)}</tbody>
            </table>
          </div>
        </>}
      </article>
      <div className="f1-home-side">
        <article className="f1-card f1-home-analyses">
          <h2>{t('homeAnalysesTitle')}</h2>
          <div className="f1-preset-tiles">{f1Presets.map(preset => <button key={preset.id} type="button" title={localized(preset.description, locale)} onClick={() => openPreset(preset)}><Icon name={preset.icon ?? 'line'} /><span>{localized(preset.title, locale)}</span></button>)}</div>
        </article>
        <div className="f1-home-pair">
          <article className="f1-card f1-home-latest">
            <h2>{t('homeLatestTitle')}</h2>
            {!summary ? <p className="f1-muted">{placeholder}</p> : summary.latest ? <>
              <p className="f1-home-event"><span className="event-round">R{summary.latest.round}</span> <strong>{summary.latest.raceName}</strong></p>
              <ol className="f1-top-ten">{summary.topTen.map((row, index) => <li key={index} title={`${driverName(row.result.Driver)} · ${row.result.Constructor?.name ?? '—'}`}><span className="f1-rank">{row.result.positionText}</span><TeamMark id={row.result.Constructor?.constructorId} /><strong>{driverName(row.result.Driver)}</strong><small>{number.format(pointsOf(row.result.points))} {t('homePointsShort').toLowerCase()}</small></li>)}</ol>
              <button type="button" className="f1-link-button" onClick={() => onOpenEvent(year, summary.latest!.round)}>{t('homeOpenResult')} →</button>
            </> : <p className="f1-muted">{t('homeNoResults')}</p>}
          </article>
          <article className="f1-card f1-home-next">
            <h2>{t(summary?.finished ? 'homeSeasonFinished' : summary?.awaiting && !summary.next ? 'homeAwaitingTitle' : 'homeNextTitle')}</h2>
            {!summary ? <p className="f1-muted">{placeholder}</p> : summary.finished ? <div className="f1-next-split">
              <div className="f1-next-main">
                <p className="f1-muted">{t(champion ? 'homeChampion' : 'homeTopDriver')}</p>
                {winner && <p className="f1-home-highlight"><TeamMark id={winner.teamId} />{winner.name}</p>}
                {winner && <p className="f1-muted">{winner.team} · {number.format(winner.points)} {t('homePointsUnit')}</p>}
                {champion ? runnerUp && <p className="f1-muted">{number.format(champion.rows[0]!.points - runnerUp.points)} {t('homeAhead')} {runnerUp.name}</p> : <button type="button" className="f1-link-button" disabled={seasons.busy} onClick={() => void seasons.sync(year)}>{t('homeGetOfficial')}</button>}
              </div>
              <Facts items={[
                ...(championTeam && championTeam.round === summary.latest?.round ? [[t('homeTeamChampion'), championTeam.rows[0]!.name]] : hasTeams && summary.teams[0] ? [[t('homeTopTeam'), summary.teams[0].name]] : []) as [string, string][],
                [t('homeMostWins'), ...leaderText(summary.highlights.wins)], [t('homeMostPodiums'), ...leaderText(summary.highlights.podiums)], [t('homeFirstOnGrid'), ...leaderText(summary.highlights.firstOnGrid)],
                [t('homeDifferentWinners'), number.format(summary.highlights.winners)],
              ]} />
            </div> : summary.next ? <>
              <p className="f1-home-event"><span className="event-round">R{summary.next.round}</span> <strong>{summary.next.raceName}</strong></p>
              <div className="f1-next-split">
                <div className="f1-next-main">
                  <p className="f1-home-highlight">{sentence(new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(summary.daysUntil(summary.next), 'day'))}</p>
                  <p className="f1-muted">{summary.next.Circuit?.circuitName ?? '—'}</p>
                  {place(summary.next) && <p className="f1-muted">{place(summary.next)}</p>}
                  {summary.next.Sprint && <p className="f1-home-tag">{t('homeSprintWeekend')}</p>}
                </div>
                <div className="f1-next-side"><Facts items={schedule(summary.next)} />{summary.next.time && <p className="f1-muted f1-home-timezone">{t('homeLocalTime')}</p>}</div>
              </div>
            </> : summary.awaiting ? <>
              <p className="f1-home-event"><span className="event-round">R{summary.awaiting.round}</span> <strong>{summary.awaiting.raceName}</strong></p>
              <div className="f1-next-main">
                <p>{t('homeAwaiting')}</p>
                <button type="button" className="f1-home-update" disabled={seasons.busy} onClick={() => void seasons.sync(year)}>{t('homeUpdateNow')} {year}</button>
              </div>
            </> : <p className="f1-muted">{t('homeNoNext')}</p>}
          </article>
        </div>
        <article className="f1-card f1-home-rounds">
          <h2>{t('homeRoundsTitle')} {summary && <small>{summary.eventsWithResults}/{summary.events}</small>}</h2>
          {!summary ? <p className="f1-muted">{placeholder}</p> : <ol className="f1-round-grid">{summary.rounds.map(({ event, winner }) => {
            const label = winner ? winner.Driver?.familyName ?? driverName(winner.Driver) : formatDate(raceDay(event), locale).replace(/^\d{4}\/|\/\d{4}$/, '');
            return <li key={event.round}><button type="button" data-pending={!winner || undefined} style={{ borderLeftColor: winner ? teamColor(winner.Constructor?.constructorId ?? '') ?? '#5a6679' : undefined }} title={`${event.raceName}${winner ? ` · ${t('homeWinner')}: ${driverName(winner.Driver)}` : ''}`} onClick={() => onOpenEvent(year, event.round)}><small>R{event.round} · {stageName(event.raceName)}</small><span>{label}</span></button></li>;
          })}</ol>}
        </article>
        <div className="f1-home-status">
          {progressText ? <p className="f1-progress" aria-live="polite">{progressText}</p> : seasons.lastSynced !== null ? <p className="f1-success" role="status">{t('syncDone')} {seasons.lastSynced}</p> : <p className="f1-muted">{year === current && summary && summary.missing > 0 ? t('homeOutdated') : `${t('lastImport')}: ${formatTimestamp(season.importedAt, locale).replace(/:\d{2}(\.\d+)?$/, '')}`}</p>}
          {year === current && <button type="button" className="f1-home-update" disabled={seasons.busy} onClick={() => void seasons.sync(year)}>{t('homeUpdateNow')} {year}</button>}
          <button type="button" className="f1-link-button" onClick={() => onNavigate('data')}>{t('homeManageData')} →</button>
        </div>
        {syncError}
      </div>
    </div>
  </section>;
}
