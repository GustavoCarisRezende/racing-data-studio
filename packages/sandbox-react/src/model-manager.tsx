import { useState } from 'react';
import type { AnalysisSummary } from '@rds/sandbox-contracts';
import { Icon } from './icons.js';
import type { Translate } from './messages.js';

const SEARCH_FROM = 8;
/** Persisted defaults and user models are the SAME collection; they are only shown in separate groups. */
export function ModelManager({ t, locale = 'en-US', items, defaultModelIds = [], onOpen, onDelete, onRefresh, onRestoreDefaults, onNew, onClose, canDeleteLegacy, disabled, loading, error, activeId }: {
  t: Translate; locale?: string; items: AnalysisSummary[]; defaultModelIds?: readonly string[];
  onOpen: (id: string) => void; onDelete: (id: string) => void; onRefresh: () => void; onRestoreDefaults?: () => void;
  onNew: () => void; onClose?: () => void; canDeleteLegacy?: boolean; disabled: boolean;
  loading: boolean; error: string; activeId?: string;
}) {
  const [search, setSearch] = useState('');
  const normalize = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  const recent = (a: AnalysisSummary, b: AnalysisSummary) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt) || a.title.localeCompare(b.title, locale, { numeric: true });
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' });
  const visible = items.filter(item => normalize(item.title).includes(normalize(search)));
  const own = visible.filter(item => !defaultModelIds.includes(item.id)).sort(recent);
  const included = visible.filter(item => defaultModelIds.includes(item.id));
  const row = (item: AnalysisSummary, mine: boolean) => {
    const locked = item.id.startsWith('legacy:') && !canDeleteLegacy;
    const active = activeId === item.id;
    return <li key={item.id} className={`rds-sb-model-card${active ? ' is-active' : ''}${mine ? ' is-own' : ''}`}>
      <Icon name={mine ? 'defaultModel' : 'models'} />
      <div className="rds-sb-model-text">
        <button className="rds-sb-model-open" type="button" aria-current={active ? 'true' : undefined} disabled={disabled || loading} onClick={() => onOpen(item.id)}>{item.title}</button>
        <small className={locked ? 'rds-sb-legacy-note' : undefined}>{locked ? t('legacyDeleteUnavailable') : mine && Number.isFinite(Date.parse(item.updatedAt)) ? `${t('savedOn')} ${date.format(new Date(item.updatedAt))}` : t('includedHint')}</small>
      </div>
      {active && <span className="rds-sb-model-badge">{t('editingModel')}</span>}
      <button className="rds-sb-model-delete" type="button" disabled={disabled || loading || locked} aria-label={`${t('deleteModel')}: ${item.title}${locked ? ` — ${t('legacyDeleteUnavailable')}` : ''}`} title={t(locked ? 'legacyDeleteUnavailable' : 'deleteModel')} onClick={() => onDelete(item.id)}><Icon name="delete" /></button>
    </li>;
  };
  return <section className="rds-sb-models" aria-label={t('models')}>
    <header className="rds-sb-models-head"><h3>{t('models')}</h3><button className="rds-sb-primary" type="button" disabled={disabled} onClick={onNew}><Icon name="plus" />{t('createVisualization')}</button></header>
    {items.length >= SEARCH_FROM && <input className="rds-sb-models-search" type="search" aria-label={t('search')} placeholder={t('search')} value={search} onChange={e => setSearch(e.target.value)} />}
    {loading && !items.length && <p role="status">{t('loading')}</p>}
    {error && <p role="alert">{error}</p>}
    <div className="rds-sb-model-cards">
      <h4>{t('ownAnalyses')}{own.length > 0 && <span>{own.length}</span>}</h4>
      {own.length > 0 ? <ul>{own.map(item => row(item, true))}</ul> : !loading && <p className="rds-sb-models-empty">{t(search ? 'noValues' : 'noModels')}</p>}
      {included.length > 0 && <><h4>{t('includedAnalyses')}<span>{included.length}</span></h4><ul>{included.map(item => row(item, false))}</ul></>}
    </div>
    <footer className="rds-sb-models-foot">
      <details className="rds-sb-model-tools"><summary>{t('manageModels')}</summary>
        <p className="rds-sb-muted">{t('modelManagementHelp')}{onRestoreDefaults && ` ${t('restoreDefaultsHelp')}`}</p>
        <button type="button" disabled={disabled || loading} onClick={onRefresh}>{t('refreshModels')}</button>
        {onRestoreDefaults && <button type="button" disabled={disabled || loading} onClick={onRestoreDefaults}>{t('restoreDefaults')}</button>}
      </details>
      {onClose && <button type="button" onClick={onClose}>{t('close')}</button>}
    </footer>
  </section>;
}
