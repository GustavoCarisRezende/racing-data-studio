import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import type { ImageExportArtifact } from '@rds/sandbox-contracts';
import type { Translate } from './messages.js';

/** Accessible modal with focus trap; restores focus to the opener (or another usable control). */
export function Modal({ label, onClose, children, alert = false, variant }: { label: string; onClose: () => void; children: ReactNode; alert?: boolean; variant?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const ownerDocument = ref.current!.ownerDocument;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    ref.current?.querySelector<HTMLElement>('input:not(:disabled), select:not(:disabled), button:not(:disabled)')?.focus();
    return () => {
      // Wait until the underlying layout is no longer inert. If the opener is
      // disabled during an async save, return focus to another usable control.
      setTimeout(() => {
        if (!ownerDocument.defaultView || ownerDocument.querySelector('.rds-sb-modal-backdrop')) return;
        const fallback = ownerDocument.querySelector<HTMLElement>('.rds-sb-models-button:not(:disabled)');
        const target = previous?.isConnected && !previous.matches(':disabled') ? previous : fallback;
        target?.focus();
      }, 0);
    };
  }, []);
  return <div className="rds-sb-modal-backdrop"><div ref={ref} className={`rds-sb-confirm${variant ? ` rds-sb-${variant}-dialog` : ''}`} role={alert ? 'alertdialog' : 'dialog'} aria-modal="true" aria-label={label} onKeyDown={event => {
    if (event.key === 'Escape') { event.stopPropagation(); onClose(); }
    if (event.key === 'Tab') {
      const elements = [...event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), [tabindex="0"]')];
      const index = elements.indexOf(document.activeElement as HTMLElement);
      if (event.shiftKey && index <= 0) { event.preventDefault(); elements.at(-1)?.focus(); }
      else if (!event.shiftKey && index === elements.length - 1) { event.preventDefault(); elements[0]?.focus(); }
    }
  }}>{children}</div></div>;
}

export function ConfirmDialog({ t, kind, detail, onAnswer }: { t: Translate; kind: 'discardChanges' | 'deleteModel'; detail: string; onAnswer: (ok: boolean) => void }) {
  return <Modal alert label={t(kind)} onClose={() => onAnswer(false)}><h3>{t(kind)}</h3><p>{detail}</p><div className="rds-sb-dialog-actions"><button type="button" className="rds-sb-cancel" onClick={() => onAnswer(false)}>{t('cancel')}</button><button type="button" className="rds-sb-primary" onClick={() => onAnswer(true)}>{t('confirm')}</button></div></Modal>;
}

export interface SaveChoices { asNew: boolean; name: string; saveFilters: boolean; saveDataSelection: boolean }
export function SaveDialog({ t, uid, currentTitle, value, onChange, onConfirm, onCancel }: { t: Translate; uid: string; currentTitle?: string; value: SaveChoices; onChange: (value: SaveChoices) => void; onConfirm: () => void; onCancel: () => void }) {
  return <Modal variant="save" label={t('saveChoice')} onClose={onCancel}>
    <h3 id={`${uid}-save`}>{t('saveChoice')}</h3>
    {currentTitle !== undefined && <label className="rds-sb-check"><input type="radio" name={`${uid}-save-mode`} checked={!value.asNew} onChange={() => onChange({ ...value, asNew: false })} />{t('updateSelected')}: {currentTitle}</label>}
    {currentTitle !== undefined && <label className="rds-sb-check"><input type="radio" name={`${uid}-save-mode`} checked={value.asNew} onChange={() => onChange({ ...value, asNew: true })} />{t('newModel')}</label>}
    {value.asNew && <label className="rds-sb-save-name">{t('newName')}<input maxLength={30} value={value.name} onChange={e => onChange({ ...value, name: e.target.value })} /></label>}
    <label className="rds-sb-check"><input type="checkbox" checked={value.saveFilters} onChange={e => onChange({ ...value, saveFilters: e.target.checked })} />{t('saveFiltersOption')}</label>
    <label className="rds-sb-check"><input type="checkbox" checked={value.saveDataSelection} onChange={e => onChange({ ...value, saveDataSelection: e.target.checked })} />{t('saveDataSelectionOption')}</label>
    <p className="rds-sb-muted">{t('latest')}</p>
    <div className="rds-sb-dialog-actions"><button type="button" className="rds-sb-cancel" onClick={onCancel}>{t('cancel')}</button><button type="button" className="rds-sb-primary" disabled={value.asNew && !value.name.trim()} onClick={onConfirm}>{t('confirm')}</button></div>
  </Modal>;
}

export type ImageBackground = 'light' | 'dark' | 'transparent';
export interface ImageChoices { format: ImageExportArtifact['format']; background: ImageBackground; legend: boolean; labels: boolean }
export function ImageExportDialog({ t, pie, value, onChange, onExport, onCancel, disabled }: { t: Translate; pie: boolean; value: ImageChoices; onChange: (value: ImageChoices) => void; onExport: () => void; onCancel: () => void; disabled: boolean }) {
  return <Modal variant="export" label={t('export')} onClose={onCancel}>
    <h3>{t('exportImage')}</h3>
    <label className="rds-sb-export-format">{t('imageFormat')}<select value={value.format} disabled={disabled} onChange={e => onChange({ ...value, format: e.target.value as ImageChoices['format'] })}><option value="png">PNG</option><option value="svg">SVG</option></select></label>
    <label className="rds-sb-export-format">{t('exportBackground')}<select value={value.background} disabled={disabled} onChange={e => onChange({ ...value, background: e.target.value as ImageBackground })}><option value="light">{t('backgroundLight')}</option><option value="dark">{t('backgroundDark')}</option><option value="transparent">{t('backgroundTransparent')}</option></select></label>
    <label className="rds-sb-check"><input type="checkbox" checked={value.legend} onChange={e => onChange({ ...value, legend: e.target.checked })} />{t('imageLegend')}</label>
    {pie && <label className="rds-sb-check"><input type="checkbox" checked={value.labels} onChange={e => onChange({ ...value, labels: e.target.checked })} />{t('imageLabels')}</label>}
    <p className="rds-sb-muted">{t('imageHelp')}</p>
    <div className="rds-sb-dialog-actions"><button type="button" className="rds-sb-cancel" onClick={onCancel}>{t('cancel')}</button><button type="button" className="rds-sb-primary" onClick={onExport}>{t('export')}</button></div>
  </Modal>;
}

export function TableExportDialog({ t, manifest, onManifest, onExport, onCancel }: { t: Translate; manifest: boolean; onManifest: (value: boolean) => void; onExport: () => void; onCancel: () => void }) {
  return <Modal variant="export" label={t('export')} onClose={onCancel}>
    <h3>{t('export')} CSV</h3>
    <label className="rds-sb-check"><input type="checkbox" checked={manifest} onChange={e => onManifest(e.target.checked)} />{t('includeManifest')}</label>
    <p className="rds-sb-muted">{t('manifestHelp')}</p>
    <div className="rds-sb-dialog-actions"><button type="button" className="rds-sb-cancel" onClick={onCancel}>{t('cancel')}</button><button type="button" className="rds-sb-primary" onClick={onExport}>{t('export')}</button></div>
  </Modal>;
}
