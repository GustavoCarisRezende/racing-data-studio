import type { CategoryModule, CategoryScreenProps } from '../types';
import car from '../../assets/formula-car.svg';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { invoke, isDesktop } from '../../platform/native';
import type { AnalysisPreset } from '@rds/sandbox-contracts';
import { Explore, type Details } from './explore';
import { nextTabIndex } from './tabs';
import { useF1Seasons } from './use-f1-seasons';
import { HomeView } from './home-view';
import { DataView } from './data-view';
import { eventPreset } from './presets';

export type F1Section = 'home' | 'analysis' | 'events' | 'data';
export const f1Sections: F1Section[] = ['home', 'analysis', 'events', 'data'];
const sectionLabel = { home: 'f1Home', analysis: 'f1Analysis', events: 'f1Events', data: 'f1Data' } as const;
const AnalysisScreen = lazy(() => import('./analysis-screen'));
const tutorialTabStep: Partial<Record<F1Section, [string, string]>> = { data: ['data-tab', 'data-content'], events: ['events-tab', 'events-content'], analysis: ['analysis-tab', 'presets'] };

function F1Screen({ t, locale, tutorial, section: requested, onSectionChange }: CategoryScreenProps) {
  const desktop = isDesktop();
  const [localSection, setLocalSection] = useState<F1Section>('home');
  const section: F1Section = f1Sections.includes(requested as F1Section) ? requested as F1Section : localSection;
  const seasons = useF1Seasons(desktop, section === 'data');
  const current = new Date().getFullYear();
  const [year, setYear] = useState(current);
  const initialYear = useRef(false);
  const [details, setDetails] = useState<Details | null>(null);
  const [detailsError, setDetailsError] = useState('');
  const [presetRequest, setPresetRequest] = useState<{ preset: AnalysisPreset; nonce: number }>();
  const [eventRequest, setEventRequest] = useState<{ year: number; round: string }>();
  const [analysisMounted, setAnalysisMounted] = useState(section === 'analysis');
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const selected = seasons.local.find((item) => item.year === year);
  const imported = Boolean(selected?.importedAt);
  useEffect(() => { if (section === 'analysis') setAnalysisMounted(true); }, [section]);
  useEffect(() => {
    if (initialYear.current || !seasons.localLoaded) return;
    initialYear.current = true;
    const latest = [...seasons.imported].sort((a, b) => b.year - a.year)[0];
    if (latest) setYear(latest.year);
  }, [seasons.localLoaded]);
  useEffect(() => { tutorial?.onLocalSnapshotsChange?.(seasons.localLoaded && seasons.imported.length > 0); }, [seasons.localLoaded, seasons.imported.length, tutorial?.onLocalSnapshotsChange]);
  useEffect(() => {
    setDetails(null); setDetailsError('');
    if (!desktop || !imported || section !== 'events') return;
    let alive = true;
    invoke<Details>('f1_season_details', { year }).then((data) => { if (alive) setDetails(data); }).catch((e: unknown) => { if (alive) setDetailsError(String(e)); });
    return () => { alive = false; };
  }, [desktop, year, imported, section, seasons.revision]);

  function navigate(next: F1Section, focusIndex?: number) {
    setLocalSection(next); onSectionChange?.(next);
    if (focusIndex !== undefined) tabRefs.current[focusIndex]?.focus();
    const step = tutorialTabStep[next];
    if (step && tutorial?.step === step[0]) tutorial.onStep(step[1]);
  }
  function openPreset(preset: AnalysisPreset) {
    setPresetRequest({ preset, nonce: Date.now() });
    navigate('analysis');
  }
  function openEvent(eventYear: number, round: string) {
    setEventRequest({ year: eventYear, round }); setYear(eventYear);
    navigate('events');
  }
  return <section className="f1-screen">
    <h1>{t('f1Heading')}</h1>
    {!desktop && <p role="status">{t('desktopOnly')}</p>}
    {desktop && <>
      <div className="f1-tab-scroll"><div className="f1-nav" role="tablist" aria-label={t('f1Tabs')}>
        {f1Sections.map((item, index) => <button key={item} ref={(node) => { tabRefs.current[index] = node; }} id={`f1-tab-${item}`} data-tutorial-target={`f1-${item}-tab`} type="button" role="tab" aria-selected={section === item} aria-controls={`f1-panel-${item}`} tabIndex={section === item ? 0 : -1}
          onKeyDown={(event) => { const target = nextTabIndex(event.key, index, f1Sections.length); if (target === null) return; event.preventDefault(); navigate(f1Sections[target]!, target); }}
          onClick={() => navigate(item)}>{t(sectionLabel[item])}</button>)}
      </div></div>
      {section === 'home' && <div id="f1-panel-home" role="tabpanel" aria-labelledby="f1-tab-home"><HomeView t={t} locale={locale} seasons={seasons} year={year} onYearChange={setYear} onNavigate={navigate} onOpenPreset={openPreset} onOpenEvent={openEvent} registerTarget={tutorial?.onTarget} /></div>}
      {analysisMounted && <div id="f1-panel-analysis" role="tabpanel" aria-labelledby="f1-tab-analysis" hidden={section !== 'analysis'}>
        <section className="f1-sandbox"><Suspense fallback={<p role="status">{t('loading')}</p>}><AnalysisScreen locale={locale} tutorial={tutorial} presetRequest={presetRequest} dataRevision={seasons.revision} /></Suspense></section>
      </div>}
      {section === 'events' && <div id="f1-panel-events" role="tabpanel" aria-labelledby="f1-tab-events" data-tutorial-target="f1-events">
        {seasons.imported.length === 0 ? <div className="f1-card f1-empty"><p>{t('noSeasonsYet')}</p><button type="button" className="f1-primary" onClick={() => navigate('data')}>{t('dataImportTitle')}</button></div> : <>
          <div className="season-controls">
            <label htmlFor="season-year">{t('season')}</label>
            <select id="season-year" value={year} onChange={(event) => setYear(Number(event.target.value))}>
              {[...new Set([...seasons.imported.map((entry) => entry.year), year])].sort((a, b) => b - a).map((item) => <option key={item} value={item}>{item}{seasons.imported.some((entry) => entry.year === item) ? '' : ` · ${t('notImported')}`}</option>)}
            </select>
          </div>
          {!imported && <p>{t('noLocal')}</p>}
          {imported && !details && !detailsError && <p role="status">{t('loading')}</p>}
          {detailsError && <div className="sync-error" role="alert">{t('loadError')} <details><summary>{t('retryDetails')}</summary><pre>{detailsError}</pre></details></div>}
          {details && imported && selected?.dataAt && <Explore t={t} locale={locale} year={year} details={details} importedAt={selected.dataAt} initialRound={eventRequest?.year === year ? eventRequest.round : undefined} onAnalyze={(event) => openPreset(eventPreset(year, Number(event.round), event.raceName))} />}
        </>}
      </div>}
      {section === 'data' && <div id="f1-panel-data" role="tabpanel" aria-labelledby="f1-tab-data"><DataView t={t} locale={locale} seasons={seasons} year={year} onYearChange={setYear} tutorial={tutorial} /></div>}
      {seasons.localError && <div className="sync-error" role="alert">{t('loadError')} <details><summary>{t('retryDetails')}</summary><pre>{seasons.localError}</pre></details></div>}
    </>}
  </section>;
}

function F1Icon() {
  return <img className="car-icon" src={car} alt="" aria-hidden="true" />;
}

export const f1: CategoryModule = {
  id: 'f1', name: 'f1Heading', description: 'f1Description', openLabel: 'open', Icon: F1Icon, Screen: F1Screen, sections: f1Sections,
};
