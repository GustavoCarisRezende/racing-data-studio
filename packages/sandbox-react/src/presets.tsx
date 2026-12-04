import type { AnalysisPreset } from '@rds/sandbox-contracts';
import { localize } from '@rds/sandbox-core';
import { Icon } from './icons.js';
import type { Translate } from './messages.js';

/** Ready-made questions shown as cards. Choosing one replaces the current (unsaved) configuration. */
export function PresetGallery({ presets, locale, t, open, onToggle, onApply, activeId, disabled, targetRef }: {
  presets: readonly AnalysisPreset[]; locale: string; t: Translate; open: boolean; onToggle: (open: boolean) => void;
  onApply: (preset: AnalysisPreset) => void; activeId?: string; disabled: boolean; targetRef?: (element: HTMLElement | null) => void;
}) {
  return <details ref={targetRef} className="rds-sb-presets" open={open} onToggle={e => { if (e.currentTarget.open !== open) onToggle(e.currentTarget.open); }}>
    <summary><span>{t('presetsTitle')}</span><small className="rds-sb-muted">{t('presetsHint')}</small></summary>
    {open && <div className="rds-sb-preset-grid">{presets.map(preset => <button key={preset.id} type="button" className="rds-sb-preset" aria-pressed={activeId === preset.id} disabled={disabled} onClick={() => onApply(preset)}>
      <Icon name={preset.icon ?? preset.visualization.kind} />
      <span><strong>{localize(preset.title, locale)}</strong><small>{localize(preset.description, locale)}</small></span>
    </button>)}</div>}
  </details>;
}
