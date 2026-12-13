import { useCallback, useMemo } from 'react';
import { invoke } from '../../platform/native';
import type { AnalysisPreset } from '@rds/sandbox-contracts';
import { Sandbox } from '@rds/sandbox-react';
import type { MessageKey } from '@rds/sandbox-react';
import { EChartsRenderer, exportChartImage } from '@rds/sandbox-echarts';
import '@rds/sandbox-react/style.css';
import type { Locale } from '../../i18n/messages';
import { createF1AnalysisProvider } from './analysis-provider';
import { createF1AnalysisStore } from './analysis-store';
import { createImageExporter, createTextExporter } from './export-service';
import { f1Presets } from './presets';
import type { TutorialBridge } from '../../onboarding';

/** F1 wording for generic sandbox labels. */
const f1SandboxMessages: Record<Locale, Partial<Record<MessageKey, string>>> = {
  'pt-BR': { compareSelections: 'Comparar temporadas', comparisonSelection: 'Comparar com a temporada', needComparisonData: 'Importe pelo menos duas temporadas para compará-las.', seriesColors: 'Usar cores das equipes', chartHelp: 'Exploração dos resultados, não classificação oficial. O gráfico usa valores arredondados; valores exatos na tabela.', empty: 'Ainda não há temporadas importadas. Vá em Dados e importe uma temporada para começar.' },
  'en-US': { compareSelections: 'Compare seasons', comparisonSelection: 'Compare with season', needComparisonData: 'Import at least two seasons to compare them.', seriesColors: 'Use team colors', chartHelp: 'Exploring results, not official standings. Charts use rounded values; exact values are in the table.', empty: 'No seasons imported yet. Go to Data and import a season to start.' },
};

const SETTINGS_OPEN_KEY = 'racing-data-studio.analysis-settings-open';
/** The settings panel starts hidden: simpler for newcomers. People who open it keep it open next time. */
const readSettingsOpen = () => { try { return globalThis.localStorage?.getItem(SETTINGS_OPEN_KEY) === 'true'; } catch { return false; } };
const writeSettingsOpen = (open: boolean) => { try { globalThis.localStorage?.setItem(SETTINGS_OPEN_KEY, String(open)); } catch { /* keep it for this session only */ } };

export default function AnalysisScreen({ locale, tutorial, presetRequest, dataRevision }: { locale: Locale; tutorial?: TutorialBridge; presetRequest?: { preset: AnalysisPreset; nonce: number }; dataRevision?: number }) {
  const provider = useMemo(() => createF1AnalysisProvider(
    (revisions) => invoke('f1_analysis_pinned', { revisions }),
    Date.now,
    (revisions) => invoke('f1_analysis_catalog', revisions ? { revisions } : undefined),
  ), []);
  const store = useMemo(() => createF1AnalysisStore(invoke), []);
  const onTutorialTarget = useCallback((target: string, element: HTMLElement | null) => tutorial?.onTarget(target, element), [tutorial?.onTarget]);
  const host = useMemo(() => ({
    presets: f1Presets, supportsExportManifest: true,
    seriesStyle: provider.seriesStyle,
    exportFiles: createTextExporter((command, args) => invoke<boolean>(command, args)),
    exportImage: createImageExporter((command, args) => invoke<boolean>(command, args)),
    onDirtyChange: tutorial?.onDirtyChange,
  }), [provider, tutorial?.onDirtyChange]);
  return <Sandbox dataRevision={dataRevision} provider={provider} store={store} host={host} locale={locale} messages={f1SandboxMessages[locale]} ChartRenderer={EChartsRenderer} chartExporter={exportChartImage} tutorialTargets={onTutorialTarget} presetRequest={presetRequest} initialPresetId="f1-championship"
    initialSettingsOpen={readSettingsOpen()} onSettingsOpenChange={(open) => { if (!tutorial?.step) writeSettingsOpen(open); /* trying it during the tour is not a preference */ }}
    onAnalysisChosen={() => { if (tutorial?.step === 'presets') tutorial.onStep('filters'); }} />;
}
