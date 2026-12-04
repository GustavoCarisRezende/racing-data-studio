import { Fragment, useMemo } from 'react';
import type { DatasetDescriptor, QueryResult, TableConfiguration, VisualizationSpec } from '@rds/sandbox-contracts';
import { createValueFormatter, fieldValueLabel, localize, logicalColumns, tableRows } from '@rds/sandbox-core';
import type { Translate } from './messages.js';

const PAGE_SIZE = 50;
/** Exact values, full-result sorting/grouping before pagination; headers toggle sort priority. */
export function ResultTable({ descriptor, visualization, unifiedEvents, result, configuration, onConfiguration, editable, page, setPage, locale, t, uid }: { descriptor: DatasetDescriptor; visualization?: VisualizationSpec; unifiedEvents: boolean; result: QueryResult; configuration?: TableConfiguration; onConfiguration: (table: TableConfiguration) => void; editable: boolean; page: number; setPage: (page: number) => void; locale: string; t: Translate; uid: string }) {
  const format = useMemo(() => createValueFormatter(locale), [locale]);
  const logical = logicalColumns(descriptor, result);
  const available = result.columns.filter(c => logical.some(column => column.id === c.id) || configuration?.columns.includes(c.id));
  const columns = configuration ? configuration.columns.flatMap(id => available.find(c => c.id === id) ?? []) : available;
  const rows = useMemo(() => tableRows(result, configuration), [result, configuration]);
  const derived = descriptor.capabilities.runningSumProfiles?.find(p => p.id === visualization?.calculation?.profileId);
  const columnLabel = (column: QueryResult['columns'][number]) => localize(derived?.metricId === column.id ? derived.measureLabel ?? derived.label : column.label, locale);
  const pages = Math.max(1, Math.ceil(result.rows.length / PAGE_SIZE));
  const safePage = Math.min(page, pages - 1);
  const sorts = configuration?.version === 2 ? configuration.sorts : configuration?.sort ? [configuration.sort] : [];
  const groupBy = configuration?.version === 2 ? configuration.groupBy : undefined;
  const visibleRows = rows.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);
  const groupColumn = columns.find(c => c.id === groupBy);
  const cellValue = (row: QueryResult['rows'][number], column: QueryResult['columns'][number]) => {
    if (unifiedEvents && column.id === descriptor.capabilities.eventUnification?.fieldId) return t('unifiedEvents');
    const field = descriptor.fields.find(f => f.id === column.id);
    const label = field?.labelField ? row.values[field.labelField] : undefined;
    return typeof label === 'string' && label.trim() ? label : field ? fieldValueLabel(field, row.values[column.id]!, locale) : format(row.values[column.id]!, column.type);
  };
  const groupLabels = new Map<string, Set<string>>();
  if (groupColumn) for (const row of rows) {
    const key = JSON.stringify(row.values[groupColumn.id]);
    const labels = groupLabels.get(key) ?? new Set<string>();
    labels.add(cellValue(row, groupColumn)); groupLabels.set(key, labels);
  }
  const numeric = (column: QueryResult['columns'][number]) => ['integer', 'decimal'].includes(column.type) && !descriptor.fields.some(f => f.id === column.id && f.role === 'dimension');
  const toggleSort = (columnId: string) => {
    const index = sorts.findIndex(s => s.columnId === columnId);
    const next = [...sorts];
    if (index < 0) next.push({ columnId, direction: 'asc' });
    else if (next[index]!.direction === 'asc') next[index] = { columnId, direction: 'desc' };
    else next.splice(index, 1);
    const ids = columns.map(c => c.id);
    onConfiguration(configuration?.version === 2 || next.length > 1 ? { version: 2, columns: ids, sorts: next, ...(groupBy ? { groupBy } : {}) } : { version: 1, columns: ids, ...(next[0] ? { sort: next[0] } : {}) });
  };
  return <section className="rds-sb-table-section" aria-labelledby={`${uid}-table`}>
    <h3 id={`${uid}-table`} className="rds-sb-sr">{t('table')} · {result.rows.length} {t('rows')}</h3>
    {!result.complete && <p role="note">{t('incomplete')}</p>}
    {result.rows.length === 0 ? <p>{t('noRows')}</p> : <><div className="rds-sb-table-scroll" role="region" aria-label={t('table')} tabIndex={0}><table><caption className="rds-sb-sr">{t('preview')} {safePage + 1}/{pages}</caption><thead><tr>{columns.map(column => {
      const priority = sorts.findIndex(s => s.columnId === column.id);
      const effectiveSort = groupBy ?? sorts[0]?.columnId;
      const effectiveDirection = groupBy ? sorts.find(s => s.columnId === groupBy)?.direction ?? 'asc' : sorts[0]?.direction;
      return <th key={column.id} scope="col" className={numeric(column) ? 'rds-sb-num' : undefined} aria-sort={effectiveSort === column.id ? effectiveDirection === 'asc' ? 'ascending' : 'descending' : undefined}><button type="button" disabled={!editable} onClick={() => toggleSort(column.id)}>{columnLabel(column)}{column.unit ? ` (${column.unit})` : ''}{priority >= 0 && <span className="rds-sb-sr"> · {t('sortPriority')} {priority + 1} ({t(sorts[priority]!.direction)})</span>}{priority >= 0 && sorts.length > 1 && <span className="rds-sb-sort-priority" aria-hidden="true"> {priority + 1}</span>}</button></th>;
    })}</tr></thead><tbody>{visibleRows.map((row, index) => <Fragment key={row.id}>
      {groupColumn && (index === 0 || row.values[groupColumn.id] !== visibleRows[index - 1]!.values[groupColumn.id]) && <tr className="rds-sb-group-row"><th scope="row" colSpan={columns.length}>{columnLabel(groupColumn)}: {groupLabels.get(JSON.stringify(row.values[groupColumn.id]))!.size === 1 ? cellValue(row, groupColumn) : format(row.values[groupColumn.id]!, groupColumn.type)}</th></tr>}
      <tr>{columns.map(column => <td key={column.id} className={numeric(column) ? 'rds-sb-num' : undefined}>{cellValue(row, column)}</td>)}</tr>
    </Fragment>)}</tbody></table></div>
      <div className="rds-sb-table-footer"><span className="rds-sb-muted">{result.rows.length} {t('rows')}</span>{pages > 1 && <nav className="rds-sb-pagination" aria-label={t('preview')}><button type="button" disabled={safePage === 0} onClick={() => setPage(safePage - 1)}>{t('previous')}</button><span aria-live="polite">{safePage + 1}/{pages}</span><button type="button" disabled={safePage + 1 >= pages} onClick={() => setPage(safePage + 1)}>{t('next')}</button></nav>}</div></>}
  </section>;
}
