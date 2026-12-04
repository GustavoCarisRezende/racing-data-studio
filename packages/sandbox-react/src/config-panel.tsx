import type { DatasetDescriptor, Filter, FieldDescriptor, RunningSumProfile, Scalar, VisualizationSpec } from '@rds/sandbox-contracts';
import { eventUnificationAvailable } from '@rds/sandbox-contracts';
import { availableDimensions, fieldValueLabel, localize } from '@rds/sandbox-core';
import { Bindings } from './bindings.js';
import { TableColumns } from './table-columns.js';
import { TableSummary } from './table-summary.js';
import { PieOptions } from './pie-options.js';
import type { Translate } from './messages.js';

type Value = Exclude<Scalar, null>;
export interface ConfigPanelProps {
  id: string; descriptor: DatasetDescriptor; value: VisualizationSpec; filters: Filter[]; profile?: RunningSumProfile;
  primaryField?: FieldDescriptor; primaryValues: Value[]; scopeOptions: { value: Value; label: string }[]; scopesLoading: boolean;
  onChange: (patch: Partial<VisualizationSpec>, notice?: 'summaryApplied') => void; onProfileChange: (profileId: string) => void;
  onToggleComparison: (enabled: boolean) => void; onChangeScope: (value: string, comparison?: boolean) => void;
  seriesColors?: { enabled: boolean; onChange: (enabled: boolean) => void };
  locale: string; t: Translate; disabled: boolean;
  fieldsRef?: (element: HTMLElement | null) => void; behaviorRef?: (element: HTMLElement | null) => void;
}

/** Settings grouped by intent: what to show, how to calculate, comparison and appearance. */
export function ConfigPanel({ id, descriptor: d, value: v, filters, profile, primaryField, primaryValues, scopeOptions, scopesLoading, onChange, onProfileChange, onToggleComparison, onChangeScope, seriesColors, locale, t, disabled, fieldsRef, behaviorRef }: ConfigPanelProps) {
  const metric = d.metrics.find(m => m.id === v.metric.metricId)!;
  const dimensions = availableDimensions(d);
  const comparisonEnabled = primaryValues.length > 1;
  const cumulativeAvailable = !profile && (!d.capabilities.runningSumProfiles?.length || v.runningSum) && v.extraDimensions === undefined && !['pie', 'scatter'].includes(v.kind) && d.capabilities.runningSum && metric.supportsRunningSum && v.metric.aggregation === 'sum' && Boolean(dimensions.find(f => f.id === v.x)?.ordered);
  const label = (fieldId: string) => localize(d.fields.find(f => f.id === fieldId)!.label, locale);
  return <aside id={id} className="rds-sb-panel rds-sb-config" aria-labelledby={`${id}-heading`}>
    <h2 id={`${id}-heading`}>{t('configuration')}</h2>
    <details ref={fieldsRef} className="rds-sb-config-section" open><summary>{t('fields')}</summary>
      <Bindings descriptor={d} value={v} onChange={onChange} onProfileChange={onProfileChange} locale={locale} t={t} disabled={disabled} />
      {profile && <p className="rds-sb-muted">{localize(profile.description, locale)}</p>}
    </details>
    {v.kind === 'table' && <TableSummary descriptor={d} value={v} onApply={next => onChange(next, 'summaryApplied')} locale={locale} t={t} disabled={disabled} />}
    {v.kind === 'pie' && <PieOptions value={v.pie} onChange={pie => onChange({ pie })} disabled={disabled} t={t} />}
    {v.kind === 'table' && <TableColumns descriptor={d} value={v} onChange={table => onChange({ table })} locale={locale} t={t} disabled={disabled} />}
    <details className="rds-sb-config-section" open><summary>{t('sectionCalculation')}</summary>
      {metric.aggregations.length === 1 || profile ? <div className="rds-sb-readonly"><span>{t('aggregationFunction')}</span><output>{t(v.metric.aggregation)}</output></div>
        : <label>{t('aggregationFunction')}<select disabled={disabled} value={v.metric.aggregation} onChange={e => onChange({ metric: { ...v.metric, aggregation: e.target.value as typeof v.metric.aggregation } })}>{metric.aggregations.map(aggregation => <option key={aggregation} value={aggregation}>{t(aggregation)}</option>)}</select></label>}
      {cumulativeAvailable && <>
        <label className="rds-sb-check"><input type="checkbox" disabled={disabled} checked={v.runningSum} onChange={e => onChange({ runningSum: e.target.checked })} />{t('cumulativeLabel')}</label>
        {v.runningSum && d.capabilities.runningSumScopes?.includes('beforeDisplayFilter') && <label>{t('cumulativeScope')}<select disabled={disabled} value={v.cumulativeScope ?? 'filteredSelection'} onChange={e => onChange({ cumulativeScope: e.target.value as VisualizationSpec['cumulativeScope'] })}>{(d.capabilities.runningSumScopes ?? ['filteredSelection']).map(scope => <option key={scope} value={scope}>{t(scope)}</option>)}</select></label>}
        {v.runningSum && <p className="rds-sb-muted">{t(v.cumulativeScope === 'beforeDisplayFilter' ? 'beforeDisplayHelp' : 'cumulativeHelp')}</p>}
      </>}
      {profile && <div className="rds-sb-filter-routing" role="note"><p>{t('displayFilters')}: {profile.displayFilterFields.map(label).join(', ')}</p><p>{t('populationFilters')}: {filters.filter(f => !profile.displayFilterFields.includes(f.fieldId)).map(f => label(f.fieldId)).join(', ') || t('none')}</p></div>}
    </details>
    {!profile && d.capabilities.comparisonDimensions.length > 0 && <details className="rds-sb-config-section" open><summary>{t('comparisonSection')}</summary>
      {primaryField && !d.capabilities.multiSelection && d.capabilities.comparisonDimensions.includes(primaryField.id) ? <>
        <label className="rds-sb-check"><input type="checkbox" disabled={disabled || scopeOptions.length < 2} checked={comparisonEnabled} onChange={e => onToggleComparison(e.target.checked)} />{t('compareSelections')}</label>
        {comparisonEnabled && <label>{t('comparisonSelection')}<select disabled={disabled} value={JSON.stringify(primaryValues[1])} onChange={e => onChangeScope(e.target.value, true)}>{scopeOptions.filter(item => item.value !== primaryValues[0]).map(item => <option key={JSON.stringify(item.value)} value={JSON.stringify(item.value)}>{fieldValueLabel(primaryField, item.value, locale, item.label)}</option>)}</select></label>}
        {primaryValues.length > 2 && <p className="rds-sb-muted">{t('selected')}: {primaryValues.map(value => fieldValueLabel(primaryField, value, locale)).join(', ')}</p>}
        {scopeOptions.length < 2 && !scopesLoading && <p className="rds-sb-muted">{t('needComparisonData')}</p>}
        <p className="rds-sb-muted">{t('comparisonHint')}</p>
      </> : <label>{t('comparison')}<select disabled={disabled || Boolean(v.comparison && (metric.requiredDimensions?.includes(v.comparison) || d.capabilities.multiSelection?.fieldId === v.comparison || d.metrics.find(m => m.id === v.secondaryMetric?.metricId)?.requiredDimensions?.includes(v.comparison)))} value={v.comparison ?? ''} onChange={e => onChange({ comparison: e.target.value || null, ...(d.capabilities.maxDimensions < 3 ? { series: null } : {}) })}><option value="">{t('none')}</option>{dimensions.filter(f => (d.capabilities.comparisonDimensions.includes(f.id) || d.capabilities.multiSelection?.fieldId === f.id) && f.id !== v.x && f.id !== v.series && metric.groupableBy.includes(f.id) && (!v.secondaryMetric || d.metrics.find(m => m.id === v.secondaryMetric?.metricId)?.groupableBy.includes(f.id))).map(f => <option key={f.id} value={f.id}>{localize(f.label, locale)}</option>)}</select></label>}
    </details>}
    <details ref={behaviorRef} className="rds-sb-config-section" open><summary>{t('sectionAppearance')}</summary>
      {d.capabilities.eventUnification && <label className="rds-sb-check"><input type="checkbox" disabled={disabled || !eventUnificationAvailable(d, filters)} checked={Boolean(v.unifyEvents)} onChange={e => onChange({ unifyEvents: e.target.checked })} />{t('unifyEvents')}</label>}
      <label className="rds-sb-check"><input type="checkbox" disabled={disabled} checked={v.unifyLegends !== false} onChange={e => onChange({ unifyLegends: e.target.checked })} />{t('unifyLegends')}</label>
      {seriesColors && v.kind !== 'table' && <label className="rds-sb-check"><input type="checkbox" checked={seriesColors.enabled} onChange={e => seriesColors.onChange(e.target.checked)} />{t('seriesColors')}</label>}
    </details>
  </aside>;
}
