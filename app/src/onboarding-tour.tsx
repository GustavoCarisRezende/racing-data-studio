import { useEffect, useRef, useState } from 'react';
import type { Locale } from './i18n/messages';
import type { TutorialAction, TutorialCornerRadii, TutorialRect, TutorialState, TutorialStep } from './onboarding';
import { tutorialCornerRadii, tutorialCutoutPath, tutorialRect, tutorialShields } from './onboarding';

type Definition = { target?: string; en: [string, string]; pt: [string, string] };
const copy: Record<TutorialStep, Definition> = {
  welcome: { en: ['Welcome to Racing Data Studio', 'Explore motorsport results on your own computer: import a season, browse its events and answer questions with ready-made analyses. This tour takes about a minute.'], pt: ['Boas-vindas ao Racing Data Studio', 'Explore resultados do automobilismo no seu computador: importe uma temporada, navegue pelos eventos e responda perguntas com análises prontas. Este tour leva cerca de um minuto.'] },
  category: { target: 'category-f1', en: ['Choose a category', 'Each category has its own data and screens. Click Formula 1 to continue.'], pt: ['Escolha uma categoria', 'Cada categoria tem seus próprios dados e telas. Clique em Fórmula 1 para continuar.'] },
  home: { target: 'f1-home', en: ['Home', 'A summary of the seasons on this device, the latest results and shortcuts to analyses.'], pt: ['Início', 'Um resumo das temporadas neste dispositivo, dos últimos resultados e atalhos para análises.'] },
  'data-tab': { target: 'f1-data-tab', en: ['Your data', 'Click Data to see where seasons are imported, updated and backed up.'], pt: ['Seus dados', 'Clique em Dados para ver onde as temporadas são importadas, atualizadas e salvas em backup.'] },
  'data-content': { target: 'f1-sync-run', en: ['Import only when you choose', 'Pick a year and press Import. Data comes from Jolpica F1 and stays on this device. Every update keeps the previous version, so you can always go back.'], pt: ['Importe só quando quiser', 'Escolha um ano e clique em Importar. Os dados vêm da Jolpica F1 e ficam neste dispositivo. Cada atualização guarda a versão anterior, então você sempre pode voltar.'] },
  'events-tab': { target: 'f1-events-tab', en: ['Events', 'Click Events to browse the calendar and the results of each race and sprint.'], pt: ['Eventos', 'Clique em Eventos para navegar pelo calendário e pelos resultados de cada corrida e sprint.'] },
  'events-content': { target: 'f1-events', en: ['Calendar and results', 'Search events, pick one to see its results and use “Analyze this event” to open it as a chart.'], pt: ['Calendário e resultados', 'Pesquise eventos, escolha um para ver os resultados e use “Analisar este evento” para abri-lo como gráfico.'] },
  'analysis-tab': { target: 'f1-analysis-tab', en: ['Analyses', 'Click Analyses to build charts and tables.'], pt: ['Análises', 'Clique em Análises para montar gráficos e tabelas.'] },
  presets: { target: 'presets', en: ['Start from a question', 'Choose a ready-made analysis — like the championship battle — and adjust it from there.'], pt: ['Comece por uma pergunta', 'Escolha uma análise pronta — como a evolução do campeonato — e ajuste a partir dela.'] },
  filters: { target: 'filters', en: ['Filters', 'Choose seasons, drivers, teams, rounds and sessions. Each chip shows what is selected.'], pt: ['Filtros', 'Escolha temporadas, pilotos, equipes, rodadas e sessões. Cada filtro mostra o que está selecionado.'] },
  'chart-types': { target: 'chart-types', en: ['Chart type', 'Switch between line, bar, table, pie and scatter at any time.'], pt: ['Tipo de gráfico', 'Alterne entre linha, barras, tabela, pizza e dispersão quando quiser.'] },
  'config-toggle': { target: 'config-toggle', en: ['Settings', 'The settings panel starts hidden. Click here when you want to change what to show, how it is calculated, comparisons or colors.'], pt: ['Configurações', 'O painel de configurações começa oculto. Clique aqui quando quiser mudar o que é mostrado, como é calculado, comparações ou cores.'] },
  save: { target: 'save', en: ['Save and export', 'Save an analysis to reopen it with new data later, or export it as PNG, SVG or CSV.'], pt: ['Salve e exporte', 'Salve uma análise para reabri-la depois com dados novos, ou exporte em PNG, SVG ou CSV.'] },
  finish: { en: ['You are ready', 'You can restart this tour any time from the menu (☰).'], pt: ['Tudo pronto', 'Você pode reiniciar este tour quando quiser pelo menu (☰).'] },
};
const ordered: TutorialStep[] = ['welcome', 'category', 'home', 'data-tab', 'data-content', 'events-tab', 'events-content', 'analysis-tab', 'presets', 'filters', 'chart-types', 'config-toggle', 'save', 'finish'];
const gates = new Set<TutorialStep>(['category', 'data-tab', 'events-tab', 'analysis-tab']);
export const nextTutorialStep = (step: TutorialStep): TutorialStep | undefined => ordered[ordered.indexOf(step) + 1];
export const previousTutorialStep = (step: TutorialStep): TutorialStep | undefined => ordered[ordered.indexOf(step) - 1];
export const tutorialSteps: readonly TutorialStep[] = ordered;
const TOUR_UI: Record<Locale, { skip: string; step: (n: number, total: number) => string; missing: string; focus: string; previous: string; next: string; finish: string; startTitle: string; startText: string }> = {
  'en-US': { skip: 'Skip tutorial', step: (n, total) => `Step ${n} of ${total}`, missing: 'This control is not available on this screen. You can continue without changing data.', focus: 'Go to highlight', previous: 'Previous', next: 'Next', finish: 'Finish',
    startTitle: 'Start here', startText: 'There are no seasons on this device yet. One click on “Import season” downloads a complete season; you can also skip and import later.' },
  'pt-BR': { skip: 'Pular tutorial', step: (n, total) => `Etapa ${n} de ${total}`, missing: 'Este controle não está disponível nesta tela. Você pode continuar sem alterar os dados.', focus: 'Ir até o destaque', previous: 'Anterior', next: 'Próximo', finish: 'Concluir',
    startTitle: 'Comece por aqui', startText: 'Ainda não há temporadas neste dispositivo. Um clique em “Importar temporada” baixa uma temporada completa; você também pode pular e importar depois.' },
};

export function OnboardingTour({ state, locale, dispatch, targetElement, onMissingTarget, onBack, hasLocalSnapshots = false }: {
  state: TutorialState; locale: Locale; dispatch: (action: TutorialAction) => void;
  targetElement?: (target: string) => HTMLElement | null;
  onMissingTarget?: (step: TutorialStep) => void;
  onBack?: (step: TutorialStep) => void;
  hasLocalSnapshots?: boolean;
}) {
  const [rect, setRect] = useState<TutorialRect | null>(null);
  const [cornerRadii, setCornerRadii] = useState<TutorialCornerRadii | null>(null);
  const [suspended, setSuspended] = useState(false);
  const [targetNode, setTargetNode] = useState<HTMLElement | null>(null);
  const [layoutVersion, setLayoutVersion] = useState(0);
  const [position, setPosition] = useState<{ top: number; left: number; arrow: 'top' | 'bottom' | 'none' }>({ top: 80, left: 12, arrow: 'none' });
  const cardRef = useRef<HTMLElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const targetRef = useRef<HTMLElement | null>(null);
  const definition = state.step ? copy[state.step] : null;
  const text = definition ? (locale === 'pt-BR' ? definition.pt : definition.en) : null;
  const ui = TOUR_UI[locale];
  const stageText = state.step === 'home' && !hasLocalSnapshots ? [ui.startTitle, ui.startText] : text;
  useEffect(() => {
    if (!state.step) { setRect(null); setCornerRadii(null); targetRef.current = null; setTargetNode(null); return; }
    const updateSuspension = () => setSuspended(Boolean(document.querySelector('.rds-sb-modal-backdrop, dialog[open]')));
    let scrolled = false;
    const update = () => {
      updateSuspension();
      if (!definition?.target) { targetRef.current = null; setTargetNode(null); setRect(null); setCornerRadii(null); return; }
      const element = targetElement?.(definition.target) ?? document.querySelector<HTMLElement>(`[data-tutorial-target="${definition.target}"]`);
      const blocked = element?.matches(':disabled,[aria-disabled="true"]') && element.getAttribute('data-tutorial-pending') !== 'true';
      if (!element?.isConnected || element.getClientRects().length === 0 || blocked) { targetRef.current = null; setTargetNode(null); setRect(null); setCornerRadii(null); return; }
      targetRef.current = element;
      setTargetNode((previous) => previous === element ? previous : element);
      if (!scrolled) { element.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: 'auto' }); scrolled = true; }
      const bounds = element.getBoundingClientRect();
      const next = tutorialRect(bounds, window.innerWidth, window.innerHeight);
      setRect((previous) => previous && previous.top === next.top && previous.left === next.left && previous.width === next.width && previous.height === next.height ? previous : next);
      const style = window.getComputedStyle(element);
      const nextRadii = tutorialCornerRadii(style, bounds.width, bounds.height);
      setCornerRadii((previous) => JSON.stringify(previous) === JSON.stringify(nextRadii) ? previous : nextRadii);
    };
    let frame = 0;
    const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(update); };
    update();
    const onResize = () => { setLayoutVersion((v) => v + 1); schedule(); };
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', schedule, true);
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'aria-selected', 'class', 'open', 'disabled', 'aria-disabled', 'data-tutorial-pending'] });
    const layoutObserver = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => { setLayoutVersion((v) => v + 1); schedule(); });
    layoutObserver?.observe(document.documentElement);
    if (cardRef.current) layoutObserver?.observe(cardRef.current);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('resize', onResize); window.removeEventListener('scroll', schedule, true); observer.disconnect(); layoutObserver?.disconnect(); };
  }, [state.step, definition?.target, targetElement]);
  useEffect(() => {
    if (!targetNode || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => setLayoutVersion((version) => version + 1));
    observer.observe(targetNode);
    return () => observer.disconnect();
  }, [targetNode]);
  useEffect(() => {
    const target = targetNode;
    if (!target) return;
    const previous = target.getAttribute('aria-describedby');
    const previousTabIndex = target.getAttribute('tabindex');
    const needsTabIndex = !target.matches('button, input, select, textarea, a[href], [tabindex]');
    if (needsTabIndex) target.tabIndex = -1;
    const ids = new Set((previous ?? '').split(/\s+/).filter(Boolean));
    ids.add('tutorial-copy');
    target.setAttribute('aria-describedby', [...ids].join(' '));
    return () => {
      if (previous === null) target.removeAttribute('aria-describedby'); else target.setAttribute('aria-describedby', previous);
      if (needsTabIndex) {
        if (previousTabIndex === null) target.removeAttribute('tabindex'); else target.setAttribute('tabindex', previousTabIndex);
      }
    };
  }, [targetNode, state.step]);
  useEffect(() => {
    if (!state.step) return;
    titleRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (document.querySelector('.rds-sb-modal-backdrop, dialog[open]')) return;
      if (event.key === 'Escape') { event.preventDefault(); dispatch({ type: 'skip' }); }
      if (event.key === 'Tab' && event.target instanceof Element && targetRef.current?.isConnected) {
        const controls = [...(cardRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled)') ?? [])];
        const skip = document.querySelector<HTMLElement>('.tutorial-skip-fixed');
        const target = targetRef.current;
        if (event.target.matches('.tutorial-skip-fixed')) {
          event.preventDefault();
          if (event.shiftKey) target.focus(); else controls[0]?.focus();
        } else if (event.target.closest('.tutorial-card')) {
          if (event.shiftKey && document.activeElement === controls[0]) { event.preventDefault(); skip?.focus(); }
          else if (!event.shiftKey && document.activeElement === controls.at(-1)) { event.preventDefault(); target.focus(); }
        } else if (event.target === target && !event.shiftKey) {
          event.preventDefault(); skip?.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [state.step, dispatch]);
  useEffect(() => {
    if (!cardRef.current) return;
    const card = cardRef.current.getBoundingClientRect();
    if (!rect) {
      const centered = { top: Math.max(8, (window.innerHeight - card.height) / 2), left: Math.max(8, (window.innerWidth - card.width) / 2), arrow: 'none' as const };
      setPosition((p) => p.top === centered.top && p.left === centered.left && p.arrow === 'none' ? p : centered);
      return;
    }
    const below = rect.top + rect.height + 14 + card.height <= window.innerHeight - 8;
    let top = below ? rect.top + rect.height + 14 : rect.top - card.height - 14;
    let left = Math.max(8, Math.min(rect.left, window.innerWidth - card.width - 8));
    const skip = document.querySelector<HTMLElement>('.tutorial-skip-fixed')?.getBoundingClientRect();
    if (skip && top < skip.bottom && top + card.height > skip.top && left < skip.right && left + card.width > skip.left) {
      if (skip.left - card.width - 8 >= 8) left = skip.left - card.width - 8;
      else if (skip.bottom + card.height <= window.innerHeight - 8) top = skip.bottom + 8;
      else top = skip.top - card.height - 8;
    }
    top = Math.max(8, Math.min(top, window.innerHeight - card.height - 8));
    const next = { top, left, arrow: (below ? 'top' : 'bottom') as 'top' | 'bottom' };
    setPosition((p) => p.top === next.top && p.left === next.left && p.arrow === next.arrow ? p : next);
  }, [rect, state.step, locale, stageText, layoutVersion]);
  if (!state.step || !stageText || suspended) return null;
  const index = ordered.indexOf(state.step);
  const next = nextTutorialStep(state.step);
  const isGate = gates.has(state.step);
  const missing = Boolean(definition?.target && !rect);
  const continueTour = () => {
    if (state.step === 'finish') dispatch({ type: 'complete' });
    else if (missing && onMissingTarget) onMissingTarget(state.step!);
    else if (next) dispatch({ type: 'advance', step: next });
  };
  const goBack = () => {
    const previous = previousTutorialStep(state.step!);
    if (previous && onBack) onBack(previous);
    else if (previous) dispatch({ type: 'back', step: previous });
  };
  const cutout = rect ? { top: rect.top - 4, left: rect.left - 4, width: rect.width + 8, height: rect.height + 8 } : null;
  const allShields = tutorialShields(cutout, window.innerWidth, window.innerHeight, cornerRadii ?? undefined);
  return <div className="tutorial-layer" aria-live="polite">
    <svg className="tutorial-dimmer" aria-hidden="true">
      <defs><mask id="tutorial-cutout" maskUnits="userSpaceOnUse">
        <rect width="100%" height="100%" fill="white" />
        {cutout && <path d={tutorialCutoutPath(cutout, cornerRadii ?? undefined)} fill="black" />}
      </mask></defs>
      <rect width="100%" height="100%" fill="rgba(0,0,0,.72)" mask="url(#tutorial-cutout)" />
    </svg>
    {allShields.map((box, i) => <div key={i} className="tutorial-shield" aria-hidden="true" style={box} />)}
    {rect && <div className="tutorial-spotlight" aria-hidden="true" style={{ top: rect.top - 4, left: rect.left - 4, width: rect.width + 8, height: rect.height + 8, borderTopLeftRadius: cornerRadii ? `${cornerRadii.topLeft[0]}px ${cornerRadii.topLeft[1]}px` : undefined, borderTopRightRadius: cornerRadii ? `${cornerRadii.topRight[0]}px ${cornerRadii.topRight[1]}px` : undefined, borderBottomRightRadius: cornerRadii ? `${cornerRadii.bottomRight[0]}px ${cornerRadii.bottomRight[1]}px` : undefined, borderBottomLeftRadius: cornerRadii ? `${cornerRadii.bottomLeft[0]}px ${cornerRadii.bottomLeft[1]}px` : undefined }} />}
    <button className="tutorial-skip-fixed" type="button" onClick={() => dispatch({ type: 'skip' })}>{ui.skip}</button>
    <section ref={cardRef} className={`tutorial-card tutorial-arrow-${position.arrow}`} role="dialog" aria-modal="false" aria-labelledby="tutorial-title" aria-describedby="tutorial-copy" style={{ top: position.top, left: position.left }}>
      <div className="tutorial-card-head"><span>{ui.step(index + 1, ordered.length)}</span></div>
      <h2 id="tutorial-title" ref={titleRef} tabIndex={-1}>{stageText[0]}</h2>
      <p id="tutorial-copy">{stageText[1]}</p>
      {missing && <p className="tutorial-target-missing" role="status">{ui.missing}</p>}
      <div className="tutorial-actions">
        {targetNode && <button type="button" className="tutorial-secondary" onClick={() => targetRef.current?.focus()}>{ui.focus}</button>}
        <button type="button" className="tutorial-secondary" disabled={!previousTutorialStep(state.step)} onClick={goBack}>{ui.previous}</button>
        {(!isGate || missing) && <button type="button" onClick={continueTour}>{state.step === 'finish' ? ui.finish : ui.next}</button>}
      </div>
    </section>
  </div>;
}
