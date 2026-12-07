import type { DatasetDescriptor } from '@rds/sandbox-contracts';
import { localize } from '@rds/sandbox-core';
import type { VisualizationIssue } from '@rds/sandbox-core';
import type { MessageKey, Translate } from './messages.js';

export type IssueAction = { kind: 'removeFilter'; fieldId: string; label: string } | { kind: 'useTable' | 'removeCumulative' | 'newAnalysis'; label: string };
/** A problem explained in plain language, optionally with the one action most likely to fix it. */
export interface SandboxIssue { message: string; action?: IssueAction }

export function errorCode(error: unknown): string {
  return error && typeof error === 'object' && 'code' in error ? String((error as { code: unknown }).code) : '';
}

export function describeError(t: Translate, error: unknown, context: { descriptor?: DatasetDescriptor; locale?: string; chart?: boolean } = {}): SandboxIssue {
  const code = errorCode(error);
  const fieldId = error && typeof error === 'object' && 'fieldId' in error ? (error as { fieldId?: unknown }).fieldId : undefined;
  const field = typeof fieldId === 'string' ? context.descriptor?.fields.find(f => f.id === fieldId) : undefined;
  if (field) {
    const label = localize(field.label, context.locale ?? 'en-US');
    return { message: `${t('incompatibleFilter')}: ${label}. ${t('removeFilterHelp')}`, action: { kind: 'removeFilter', fieldId: field.id, label: `${t('actionRemoveFilter')}: ${label}` } };
  }
  if (code === 'ORDER_UNAVAILABLE') return { message: t('orderUnavailable'), action: { kind: 'removeCumulative', label: t('actionRemoveCumulative') } };
  if (code === 'REVISION_MISSING') return { message: t('revisionMissing'), action: { kind: 'newAnalysis', label: t('actionNewAnalysis') } };
  if (code === 'LIMIT_EXCEEDED') return context.chart ? { message: t('chartLimit'), action: { kind: 'useTable', label: t('actionUseTable') } } : { message: t('tableLimit') };
  if (code === 'EXPORT_CANCELLED') return { message: t('exportCancelled') };
  if (code === 'EXPORT_TOO_LARGE') return { message: t('exportTooLarge') };
  if (code.startsWith('EXPORT_') || code === 'INVALID_EXPORT') return { message: t('exportFailed') };
  return { message: `${t('error')}${/^[A-Z_]{1,40}$/.test(code) ? ` (${code})` : ''}` };
}

const ISSUE_KEYS: Record<VisualizationIssue, MessageKey> = { lineNeedsOrderedAxis: 'lineNeedsOrderedAxis', pieUnavailable: 'pieUnavailable', scatterUnavailable: 'scatterUnavailable', invalid: 'invalid' };
export function describeVisualizationIssue(t: Translate, issue: VisualizationIssue): SandboxIssue {
  return { message: t(ISSUE_KEYS[issue]) };
}
