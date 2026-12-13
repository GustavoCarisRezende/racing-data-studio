import { StrictMode, useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { categories } from './categories/registry';
import { messages, type Locale } from './i18n/messages';
import { invoke, isDesktop, isUpgradedInstall } from './platform/native';
import { isFullscreenShortcut, openProject, GITHUB_URL, runFullscreenToggle } from './desktop-bridge';
import logo from './assets/rds-logo.svg';
import background from './assets/header-background.svg';
import categoryMark from './assets/category-mark.svg';
import { initialTutorialState, readTutorialStatus, tutorialReducer, tutorialStorage, writeTutorialStatus, type TutorialStep } from './onboarding';
import { nextTutorialStep, OnboardingTour } from './onboarding-tour';
import { RestartConfirmation } from './restart-confirmation';
import { UpdateDialog } from './update-dialog';
import { ZoomControls } from './zoom-controls';
import { compactCategoryViewport } from './viewport-layout';
import './style.css';

const LOCALE_KEY = 'racing-data-studio.locale';
/** Saved choice first, then the system language. */
export function initialLocale(): Locale {
  try { const saved = globalThis.localStorage?.getItem(LOCALE_KEY); if (saved === 'pt-BR' || saved === 'en-US') return saved; } catch { /* storage unavailable */ }
  return navigator.language.toLowerCase().startsWith('pt') ? 'pt-BR' : 'en-US';
}
export type Route = { category: string | null; section?: string };
/** `#/f1/analysis` → { category: 'f1', section: 'analysis' }. Unknown categories fall back to the category list. */
export function parseRoute(hash: string): Route {
  const [category, section] = hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  const module = categories.find(item => item.id === category);
  if (!module) return { category: null };
  return { category: module.id, ...(section && module.sections?.includes(section) ? { section } : {}) };
}
export const routeHash = (route: Route) => route.category ? `#/${route.category}${route.section ? `/${route.section}` : ''}` : '#/';

export function App() {
  const [locale, setLocaleState] = useState<Locale>(initialLocale);
  const setLocale = (next: Locale) => { setLocaleState(next); try { globalThis.localStorage?.setItem(LOCALE_KEY, next); } catch { /* keep in memory */ } };
  const [route, setRouteState] = useState<Route>(() => parseRoute(window.location.hash));
  const activeId = route.category;
  const routeRef = useRef(route); routeRef.current = route;
  const setRoute = (next: Route, replace = false) => {
    setRouteState(next);
    const hash = routeHash(next);
    if (window.location.hash !== hash) { try { window.history[replace ? 'replaceState' : 'pushState'](null, '', hash); } catch { /* history unavailable */ } }
  };
  const setActiveId = (id: string | null) => setRoute({ category: id });
  const [query, setQuery] = useState('');
  const [shellError, setShellError] = useState('');
  const [tutorial, dispatchTutorial] = useReducer(tutorialReducer, initialTutorialState);
  const [dirty, setDirty] = useState(false);
  const [hasLocalSnapshots, setHasLocalSnapshots] = useState(false);
  const [confirmRestart, setConfirmRestart] = useState(false);
  const [pendingNavigation, setPendingNavigation] = useState<(() => void) | null>(null);
  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [resetError, setResetError] = useState(false);
  const [resetStatus, setResetStatus] = useState<'rolledBack' | 'cleanupPending' | null>(null);
  const [updatesOpen, setUpdatesOpen] = useState(false);
  const appliedZoom = useRef(1);
  const compactFrame = useRef(0);
  const [compactLayout, setCompactLayout] = useState(() => compactCategoryViewport(window.innerWidth, window.innerHeight, 1));
  const fullscreenBusy = useRef(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const resetDialogRef = useRef<HTMLDialogElement>(null);
  const resetCancelRef = useRef<HTMLButtonElement>(null);
  const resetBusyRef = useRef(false);
  const tutorialElements = useRef(new Map<string, HTMLElement>());
  const menuRef = useRef<HTMLDetailsElement>(null);
  const t = (key: keyof typeof messages['en-US']) => messages[locale][key];
  const desktop = isDesktop();
  const active = categories.find((category) => category.id === activeId);
  const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const filteredCategories = categories.filter((category) => normalize(t(category.name)).includes(normalize(query)));
  useEffect(() => { document.documentElement.lang = locale; }, [locale]);
  useEffect(() => {
    if (!desktop) return;
    let mounted = true;
    void invoke<string>('reset_status').then((status) => {
      if (mounted && (status === 'rolledBack' || status === 'cleanupPending')) setResetStatus(status);
    }).catch(() => {});
    return () => { mounted = false; };
  }, [desktop]);
  useEffect(() => {
    const closeOutsideMenu = (event: PointerEvent) => {
      const menu = menuRef.current;
      if (menu?.open && event.target instanceof Node && !menu.contains(event.target)) menu.open = false;
    };
    document.addEventListener('pointerdown', closeOutsideMenu);
    return () => document.removeEventListener('pointerdown', closeOutsideMenu);
  }, []);
  const measureCompactLayout = useCallback(() => {
    cancelAnimationFrame(compactFrame.current);
    compactFrame.current = requestAnimationFrame(() => setCompactLayout(
      compactCategoryViewport(window.innerWidth, window.innerHeight, appliedZoom.current),
    ));
  }, []);
  const onZoomChange = useCallback((factor: number) => {
    appliedZoom.current = factor;
    measureCompactLayout();
  }, [measureCompactLayout]);
  useEffect(() => {
    measureCompactLayout();
    window.addEventListener('resize', measureCompactLayout);
    return () => { cancelAnimationFrame(compactFrame.current); window.removeEventListener('resize', measureCompactLayout); };
  }, [measureCompactLayout]);
  useEffect(() => {
    if (readTutorialStatus(tutorialStorage()) !== 'eligible') return;
    // Someone who already used the app keeps their data but not the old WebView preferences.
    if (isUpgradedInstall()) writeTutorialStatus(tutorialStorage(), 'skipped');
    else dispatchTutorial({ type: 'start' });
  }, []);
  useEffect(() => {
    if (tutorial.status === 'completed' || tutorial.status === 'skipped') writeTutorialStatus(tutorialStorage(), tutorial.status);
  }, [tutorial.status]);
  useEffect(() => {
    const dialog = resetDialogRef.current;
    if (resetDialogOpen && dialog && !dialog.open) {
      dialog.showModal();
      resetCancelRef.current?.focus();
    } else if (!resetDialogOpen && dialog?.open) dialog.close();
  }, [resetDialogOpen]);
  const tutorialTarget = useCallback((target: string) => {
    const registered = tutorialElements.current.get(target);
    return registered?.isConnected ? registered : document.querySelector<HTMLElement>(`[data-tutorial-target="${target}"]`);
  }, []);
  const registerTutorialTarget = useCallback((target: string, element: HTMLElement | null) => {
    if (element) tutorialElements.current.set(target, element);
    else tutorialElements.current.delete(target);
  }, []);
  const setTutorialStep = useCallback((step: string) => dispatchTutorial({ type: 'advance', step: step as TutorialStep }), []);
  const restartTour = () => { setActiveId(null); setQuery(''); setDirty(false); setHasLocalSnapshots(false); dispatchTutorial({ type: 'start' }); };
  const beginRestart = () => {
    if (dirty) setConfirmRestart(true);
    else restartTour();
  };
  const confirmRestartTour = () => { setConfirmRestart(false); restartTour(); };
  const confirmNavigation = (proceed: () => void) => {
    if (dirty) setPendingNavigation(() => proceed);
    else proceed();
  };
  const leaveCategory = () => { setActiveId(null); setDirty(false); setHasLocalSnapshots(false); };
  const dirtyRef = useRef(dirty); dirtyRef.current = dirty;
  // Browser/mouse back and forward follow the URL; leaving unsaved work still asks first.
  useEffect(() => {
    const onPop = () => {
      const next = parseRoute(window.location.hash);
      const previous = routeRef.current;
      if (dirtyRef.current && next.category !== previous.category) {
        try { window.history.pushState(null, '', routeHash(previous)); } catch { /* ignore */ }
        setPendingNavigation(() => () => { setDirty(false); setRoute(next); });
        return;
      }
      setRouteState(next);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const cancelReset = () => {
    if (resetBusyRef.current) return;
    setResetError(false);
    setResetDialogOpen(false);
  };
  const resetApplication = async () => {
    if (!desktop || resetBusyRef.current) return;
    resetBusyRef.current = true;
    setResetBusy(true);
    setResetError(false);
    try {
      await invoke('reset_application');
    } catch {
      resetBusyRef.current = false;
      setResetBusy(false);
      setResetError(true);
    }
  };
  const continueWithoutTarget = (step: TutorialStep) => {
    if (step === 'category') { setActiveId('f1'); dispatchTutorial({ type: 'advance', step: 'home' }); return; }
    const next: Partial<Record<TutorialStep, TutorialStep>> = { 'data-tab': 'data-content', 'events-tab': 'events-content', 'analysis-tab': 'presets' };
    dispatchTutorial({ type: 'advance', step: next[step] ?? nextTutorialStep(step) ?? 'finish' });
  };
  // Going back re-opens the screen the previous step explains.
  const backTutorial = (step: TutorialStep) => {
    if (step === 'category') {
      confirmNavigation(() => { leaveCategory(); dispatchTutorial({ type: 'back', step }); }); return;
    }
    const tab = ({ home: 'f1-home-tab', 'data-tab': 'f1-home-tab', 'data-content': 'f1-data-tab', 'events-tab': 'f1-data-tab', 'events-content': 'f1-events-tab', 'analysis-tab': 'f1-events-tab',
      presets: 'f1-analysis-tab', filters: 'f1-analysis-tab', 'chart-types': 'f1-analysis-tab', 'config-toggle': 'f1-analysis-tab', save: 'f1-analysis-tab' } as Partial<Record<TutorialStep, string>>)[step];
    if (tab) tutorialTarget(tab)?.click();
    dispatchTutorial({ type: 'back', step });
  };
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (isFullscreenShortcut(event) && isDesktop()) {
        event.preventDefault();
        void runFullscreenToggle(fullscreenBusy, () => invoke('toggle_fullscreen'), () => setShellError(t('fullscreenError')));
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k' && searchRef.current && !dialogRef.current?.open) {
        event.preventDefault();
        searchRef.current.focus();
      } else if (event.key === 'Escape' && document.activeElement === searchRef.current) {
        searchRef.current?.blur();
      }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [locale]);

  return <div className={`app-shell${active ? ' app-shell--category' : ''}${active && compactLayout ? ' app-shell--compact' : ''}`}>
    <header className="masthead">
      <div className="brand">
        <img className="brand-image" src={logo} alt={t('title')} />
        <span className="brand-separator" aria-hidden="true" />
        <strong className="brand-text" aria-hidden="true">{t('title')}</strong>
      </div>
      {active && <span className="masthead-category" aria-hidden="true">{t(active.name)}</span>}
      <div className="header-actions">
      <div className="locale-control">
        <label htmlFor="locale">{t('language')}</label>
        <div className="select-wrap">
          <select id="locale" aria-label={t('language')} value={locale} onChange={(event) => setLocale(event.target.value as Locale)}>
            <option value="pt-BR">Português (Brasil)</option><option value="en-US">English (US)</option>
          </select>
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 7 5 5 5-5" /></svg>
        </div>
      </div>
      <details ref={menuRef} className="tutorial-menu" onKeyDown={(event) => { if (event.key === 'Escape') event.currentTarget.open = false; }}>
        <summary aria-label={t('openMenu')} title={t('menu')}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" /></svg></summary>
        <div className="tutorial-menu-options">
          <ZoomControls locale={locale} onZoomChange={onZoomChange} />
          <hr />
          <button type="button" onClick={(event) => { event.currentTarget.closest('details')?.removeAttribute('open'); beginRestart(); }}>{t('howToUse')}</button>
          <button type="button" disabled={!desktop} onClick={(event) => {
            event.currentTarget.closest('details')?.removeAttribute('open'); setUpdatesOpen(true);
          }}>{t('checkUpdates')}</button>
          <hr />
          <button className="reset-menu-option" type="button" disabled={!desktop} title={!desktop ? t('resetDesktopOnly') : undefined} onClick={(event) => {
            event.currentTarget.closest('details')?.removeAttribute('open');
            if (desktop) { setResetError(false); setResetDialogOpen(true); }
          }}>{t('resetSettings')}</button>
        </div>
      </details>
      </div>
    </header>
    <UpdateDialog locale={locale} open={updatesOpen} onOpen={() => setUpdatesOpen(true)} onClose={() => setUpdatesOpen(false)} dirty={dirty} blocked={resetBusy || resetDialogOpen} />
    <main className="main">
      <img className="background-art" src={background} alt="" aria-hidden="true" />
      {resetStatus && <div className="content" role="alert">{t(resetStatus === 'rolledBack' ? 'resetRolledBack' : 'resetCleanupPending')} <button type="button" onClick={() => setResetStatus(null)}>{t('close')}</button></div>}
      <div className="content">{active ? <div className="module-screen"><button className="back" type="button" onClick={() => confirmNavigation(leaveCategory)}>{t('back')}</button><active.Screen t={t} locale={locale} confirmNavigation={confirmNavigation} section={route.section} onSectionChange={(section) => setRoute({ category: active.id, section })} tutorial={{ step: tutorial.step, onStep: setTutorialStep, onTarget: registerTutorialTarget, onDirtyChange: setDirty, onLocalSnapshotsChange: setHasLocalSnapshots, hasLocalSnapshots }} /></div> : <>
        <section className="intro" aria-labelledby="categories-heading">
          <img className="intro-mark" src={categoryMark} alt="" aria-hidden="true" />
          <div className="intro-copy"><h1 id="categories-heading">{t('intro')}</h1><p>{t('subtitle')}</p></div>
        </section>
        <div className="search-box">
          <svg className="search-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.8" /><path d="m15.7 15.7 5 5" /></svg>
          <input ref={searchRef} type="search" aria-label={t('search')} value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t('search')} autoComplete="off" />
          <kbd>Ctrl + K</kbd>
        </div>
        <section className="category-list" aria-label={t('intro')}>
          {filteredCategories.map((category) => <button className="category-card" key={category.id} type="button" data-tutorial-target={`category-${category.id}`} onClick={() => { setActiveId(category.id); setDirty(false); if (tutorial.step === 'category') dispatchTutorial({ type: 'advance', step: 'home' }); }} aria-label={t(category.openLabel)} aria-describedby={`category-${category.id}-description`}>
            <span className="card-accent" aria-hidden="true" /><category.Icon /><span className="card-divider" aria-hidden="true" />
            <span className="card-copy"><strong>{t(category.name)}</strong><span id={`category-${category.id}-description`}>{t(category.description)}</span></span>
            <svg className="card-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg>
          </button>)}
          {filteredCategories.length === 0 && <p className="empty-state" role="status">{t('noResults')}</p>}
        </section>
      </>}</div>
    </main>
    <footer className="footer">
      <a className="footer-link" href={GITHUB_URL} onClick={(event) => { event.preventDefault(); void openProject(isDesktop(), (command) => invoke(command), (url, target, features) => window.open(url, target, features)).catch(() => setShellError(t('githubError'))); }}><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 .9a11.1 11.1 0 0 0-3.51 21.64c.55.1.75-.24.75-.53v-1.87c-3.06.66-3.7-1.3-3.7-1.3-.5-1.27-1.22-1.61-1.22-1.61-1-.68.08-.67.08-.67 1.1.08 1.68 1.13 1.68 1.13.98 1.67 2.56 1.19 3.18.91.1-.71.38-1.19.7-1.47-2.45-.28-5.02-1.23-5.02-5.47 0-1.21.43-2.2 1.13-2.98-.11-.27-.49-1.41.11-2.94 0 0 .93-.3 3.05 1.14A10.6 10.6 0 0 1 12 6.77c.94 0 1.89.13 2.77.37 2.12-1.44 3.04-1.14 3.04-1.14.61 1.53.23 2.67.12 2.94.71.78 1.13 1.77 1.13 2.98 0 4.25-2.58 5.19-5.04 5.46.4.35.75 1.02.75 2.06v2.57c0 .3.2.63.76.53A11.11 11.11 0 0 0 12 .9Z" /></svg>{t('github')}</a>
      <span className="footer-disclaimer">{t('disclaimer')}</span>
      <button className="footer-about" type="button" aria-label={t('about')} onClick={() => dialogRef.current?.showModal()}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 10.5v6.2m0-10.3v.5" /></svg><span>{t('about')}</span>
      </button>
    </footer>
    {shellError && <p className="shell-error" role="alert">{shellError}</p>}
    <OnboardingTour state={tutorial} locale={locale} dispatch={dispatchTutorial} targetElement={tutorialTarget} hasLocalSnapshots={hasLocalSnapshots} onMissingTarget={continueWithoutTarget} onBack={backTutorial} />
    <dialog ref={dialogRef} aria-labelledby="about-title"><h2 id="about-title">{t('title')}</h2><h3>{t('aboutPurpose')}</h3><p>{t('aboutPurposeText')}</p><h3>{t('aboutStart')}</h3><p>{t('aboutStartText')}</p><h3>{t('aboutData')}</h3><p>{t('aboutDataText')}</p><h3>{t('aboutContribute')}</h3><p>{t('aboutContributeText')}</p><h3>{t('aboutLicenses')}</h3><p>{t('aboutLicensesText')}</p><div className="dialog-actions"><button type="button" className="dialog-cancel" onClick={() => dialogRef.current?.close()}>{t('close')}</button></div></dialog>
    <RestartConfirmation open={confirmRestart || pendingNavigation !== null} locale={locale} navigation={pendingNavigation !== null}
      onCancel={() => { setPendingNavigation(null); setConfirmRestart(false); }}
      onConfirm={() => {
        if (pendingNavigation) { setPendingNavigation(null); pendingNavigation(); }
        else confirmRestartTour();
      }} />
    <dialog ref={resetDialogRef} className="reset-dialog" aria-modal="true" aria-labelledby="reset-title" aria-describedby="reset-description" onCancel={(event) => { event.preventDefault(); cancelReset(); }}>
      <h2 id="reset-title">{t('resetSettings')}</h2>
      <p id="reset-description">{t('resetWarning')}</p>
      {resetBusy && <p className="reset-status" role="status">{t('resetPending')}</p>}
      {resetError && <p className="reset-error" role="alert">{t('resetError')}</p>}
      <div className="dialog-actions">
        <button ref={resetCancelRef} className="dialog-cancel" type="button" disabled={resetBusy} onClick={cancelReset}>{t('cancel')}</button>
        <button className="dialog-confirm" type="button" disabled={resetBusy} onClick={() => void resetApplication()}>{resetBusy ? t('resetPending') : t('resetConfirm')}</button>
      </div>
    </dialog>
  </div>;
}

async function start() {
  // Development only: `?demo` (or `?demo=empty`) simulates the desktop backend with synthetic data (`&lang=en` for English names).
  if (import.meta.env.DEV) {
    const query = new URLSearchParams(window.location.search);
    const mode = query.get('demo');
    if (mode !== null) { const { installDemoIpc } = await import('./dev/demo-ipc'); installDemoIpc(mode, query.get('lang') === 'en'); }
  }
  const rootElement = document.getElementById('root');
  if (rootElement) createRoot(rootElement).render(<StrictMode><App /></StrictMode>);
}
void start();
