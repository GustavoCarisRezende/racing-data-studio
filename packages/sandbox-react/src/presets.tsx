import type { AnalysisPreset, AnalysisSummary } from '@rds/sandbox-contracts';
import { localize } from '@rds/sandbox-core';
import { Icon } from './icons.js';
import type { Translate } from './messages.js';

/** One place to pick an analysis: ready-made questions first, then the user's saved analyses (star icon). */
export function PresetGallery({ presets, saved, locale, t, open, onToggle, onApply, onOpenSaved, activeId, activeSavedId, disabled, targetRef }: {
  presets: readonly AnalysisPreset[]; saved: readonly AnalysisSummary[]; locale: string; t: Translate; open: boolean; onToggle: (open: boolean) => void;
  onApply: (preset: AnalysisPreset) => void; onOpenSaved: (id: string) => void; activeId?: string; activeSavedId?: string; disabled: boolean; targetRef?: (element: HTMLElement | null) => void;
}) {
  return <details ref={targetRef} className="rds-sb-presets" open={open} onToggle={e => { if (e.currentTarget.open !== open) onToggle(e.currentTarget.open); }}>
    <summary><span>{t('presetsTitle')}</span><small className="rds-sb-muted">{t('presetsHint')}</small></summary>
    {open && <div className="rds-sb-preset-grid">
      {presets.map(preset => <button key={preset.id} type="button" className="rds-sb-preset" title={localize(preset.description, locale)} aria-pressed={activeId === preset.id} disabled={disabled} onClick={() => onApply(preset)}>
        <Icon name={preset.icon ?? preset.visualization.kind} />
        <span>{localize(preset.title, locale)}</span>
      </button>)}
      {saved.map(item => <button key={`saved:${item.id}`} type="button" className="rds-sb-preset rds-sb-preset-saved" title={`${t('savedByYou')}: ${item.title}`} aria-pressed={activeSavedId === item.id} disabled={disabled} onClick={() => onOpenSaved(item.id)}>
        <Icon name="defaultModel" />
        <span>{item.title}</span>
      </button>)}
    </div>}
  </details>;
}
