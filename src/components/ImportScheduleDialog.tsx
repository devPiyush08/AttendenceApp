import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileSpreadsheet,
  FileUp,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';
import {
  ImportedScheduleEntry,
  parseAndValidateScheduleCsv,
  partitionMergeEntries,
  SCHEDULE_TEMPLATE_SHEET_URL,
} from '../lib/scheduleImport';
import { Subject } from '../lib/sketchbook';
import { useToast } from '../contexts/ToastContext';

export type ScheduleImportMode = 'merge' | 'replace';

interface ImportScheduleDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  existingSubjects: Subject[];
  semesterName?: string;
  onImport: (entries: ImportedScheduleEntry[], mode: ScheduleImportMode) => Promise<void>;
}

export function ImportScheduleDialog({
  open,
  onOpenChange,
  existingSubjects,
  semesterName,
  onImport,
}: ImportScheduleDialogProps) {
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [rawText, setRawText] = useState('');
  const [fileName, setFileName] = useState('');
  const [pasteOpen, setPasteOpen] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [mode, setMode] = useState<ScheduleImportMode>('merge');
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const parseResult = useMemo(() => {
    if (!rawText.trim()) return null;
    return parseAndValidateScheduleCsv(rawText);
  }, [rawText]);

  const mergeStats = useMemo(() => {
    if (!parseResult || !parseResult.ok) return null;
    return partitionMergeEntries(existingSubjects, parseResult.entries);
  }, [parseResult, existingSubjects]);

  const resetState = () => {
    setRawText('');
    setFileName('');
    setPasteOpen(false);
    setIsDragging(false);
    setMode('merge');
    setConfirmReplace(false);
    setSubmitting(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleOpenChange = (next: boolean) => {
    if (!next) resetState();
    onOpenChange(next);
  };

  const readCsvFile = (file: File) => {
    setFileName(file.name);
    setConfirmReplace(false);
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      setRawText(content);
    };
    reader.onerror = () => {
      showToast({ message: 'Could not read the selected CSV file' });
    };
    reader.readAsText(file);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    readCsvFile(file);
  };

  const handleDrop = (e: React.DragEvent<HTMLButtonElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    readCsvFile(file);
  };

  const handleClear = () => {
    setRawText('');
    setFileName('');
    setConfirmReplace(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleSubmit = async () => {
    if (!parseResult || !parseResult.ok) return;
    if (mode === 'replace' && !confirmReplace) {
      setConfirmReplace(true);
      return;
    }

    setSubmitting(true);
    try {
      await onImport(parseResult.entries, mode);
      handleOpenChange(false);
    } finally {
      setSubmitting(false);
    }
  };

  const isValid = Boolean(parseResult && parseResult.ok);
  const canConfirmMerge =
    mode === 'merge' && isValid && Boolean(mergeStats && mergeStats.toAdd.length > 0);
  const canConfirm = mode === 'replace' ? isValid : canConfirmMerge;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="no-scrollbar mx-auto box-border w-full min-w-0 max-w-[calc(100vw-24px)] overflow-x-hidden p-3.5 sm:max-w-[490px] sm:p-5">
        <DialogHeader className="min-w-0">
          <DialogTitle>Import Schedule</DialogTitle>
          <DialogDescription className="break-words">
            Import your timetable CSV{semesterName ? ` into ${semesterName}` : ''}.
          </DialogDescription>
        </DialogHeader>

        <div className="mt-2.5 min-w-0 space-y-2.5">
          {/* Section A — Have a CSV file? */}
          <section
            className="min-w-0 space-y-2 overflow-hidden rounded-[13px] p-2.5"
            style={{
              background: 'var(--surface-2)',
              border: '1.6px solid var(--border)',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[12.5px] font-bold">
                <FileUp className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--sage-d)' }} />
                <span>Have a CSV file?</span>
              </div>
              {rawText && (
                <button
                  type="button"
                  onClick={handleClear}
                  className="cursor-pointer border-0 bg-transparent px-1 py-0.5 text-[11px] font-bold underline"
                  style={{ color: 'var(--muted)' }}
                >
                  Clear
                </button>
              )}
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              onChange={handleFileChange}
              className="hidden"
              id="schedule-csv-upload"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`flex w-full min-w-0 cursor-pointer flex-col items-center justify-center overflow-hidden rounded-[11px] px-3 text-center transition-colors ${
                fileName ? 'gap-0.5 py-2' : 'gap-1 py-3'
              }`}
              style={{
                background: isDragging ? 'var(--sage-bg)' : 'var(--surface)',
                border: isDragging
                  ? '2px dashed var(--sage-d)'
                  : '1.8px dashed var(--border)',
                color: 'var(--ink)',
              }}
            >
              <span
                className="grid h-9 w-9 shrink-0 place-items-center rounded-full"
                style={{
                  background: 'var(--sage-bg)',
                  color: 'var(--sage-d)',
                  border: '1.5px solid var(--sage-d)',
                }}
              >
                <FileSpreadsheet className="h-4 w-4" />
              </span>
              <span className="block w-full min-w-0 truncate text-[12.5px] font-bold" title={fileName || undefined}>
                {fileName ? `Loaded: ${fileName}` : 'Click to upload .csv file'}
              </span>
              <span className="block w-full min-w-0 truncate text-[11px]" style={{ color: 'var(--muted)' }}>
                {fileName ? 'Tap to choose a different file' : 'or drag & drop a .csv file here'}
              </span>
            </button>

            {/* Optional collapsible paste CSV box */}
            <div>
              <button
                type="button"
                onClick={() => setPasteOpen((prev) => !prev)}
                className="inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent px-0.5 py-0.5 text-[11.5px] font-bold"
                style={{ color: 'var(--muted)' }}
                aria-expanded={pasteOpen}
              >
                <span>Or paste CSV rows</span>
                {pasteOpen ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>
              {pasteOpen && (
                <textarea
                  id="schedule-csv-paste"
                  rows={4}
                  value={rawText}
                  onChange={(e) => {
                    setRawText(e.target.value);
                    setFileName('');
                    setConfirmReplace(false);
                  }}
                  placeholder={
                    'Day,Start Time (24-hr),End Time (24-hr),Subject Name,Course Code (Optional),Type,Room (Optional)\nMon,09:00,10:00,Linear Algebra,MA101,Class,B-204'
                  }
                  className="sk-input mt-1.5 w-full resize-y p-2.5 font-mono text-[11px] leading-relaxed"
                />
              )}
            </div>

            {/* Validation Error */}
            {parseResult && !parseResult.ok && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-[10px] p-2.5 text-[11.5px] font-semibold"
                style={{
                  background: 'var(--terra-bg)',
                  color: 'var(--terra)',
                  border: '1.5px solid var(--terra)',
                }}
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span className="min-w-0 break-words">{parseResult.error}</span>
              </div>
            )}

            {/* Valid Preview Summary + Mode Toggle */}
            {parseResult && parseResult.ok && (
              <div
                className="min-w-0 space-y-2 overflow-hidden rounded-[11px] p-2.5"
                style={{
                  background: 'var(--sage-bg)',
                  border: '1.6px solid var(--sage-d)',
                }}
              >
                <div className="break-words text-[12.5px] font-bold" style={{ color: 'var(--sage-d)' }}>
                  Found {parseResult.summary.totalClasses}{' '}
                  {parseResult.summary.totalClasses === 1 ? 'class' : 'classes'} across{' '}
                  {parseResult.summary.uniqueDays}{' '}
                  {parseResult.summary.uniqueDays === 1 ? 'day' : 'days'}
                  <span className="font-medium opacity-85">
                    {' '}
                    · {parseResult.summary.uniqueSubjects}{' '}
                    {parseResult.summary.uniqueSubjects === 1 ? 'subject' : 'subjects'}
                  </span>
                </div>

                {/* Merge vs Replace segmented switch */}
                <div className="grid min-w-0 grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('merge');
                      setConfirmReplace(false);
                    }}
                    className="min-w-0 cursor-pointer truncate rounded-[9px] px-2 py-1.5 text-[11px] font-bold transition-all sm:px-2.5 sm:text-[11.5px]"
                    style={{
                      background: mode === 'merge' ? 'var(--surface)' : 'transparent',
                      color: mode === 'merge' ? 'var(--ink)' : 'var(--sage-d)',
                      border:
                        mode === 'merge'
                          ? '1.6px solid var(--border)'
                          : '1.6px dashed var(--sage-d)',
                      boxShadow: mode === 'merge' ? 'var(--shadow-sm)' : 'none',
                    }}
                  >
                    Merge (Recommended)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('replace');
                      setConfirmReplace(false);
                    }}
                    className="min-w-0 cursor-pointer truncate rounded-[9px] px-2 py-1.5 text-[11px] font-bold transition-all sm:px-2.5 sm:text-[11.5px]"
                    style={{
                      background: mode === 'replace' ? 'var(--terra-bg)' : 'transparent',
                      color: mode === 'replace' ? 'var(--terra)' : 'var(--sage-d)',
                      border:
                        mode === 'replace'
                          ? '1.6px solid var(--terra)'
                          : '1.6px dashed var(--sage-d)',
                      boxShadow: mode === 'replace' ? 'var(--shadow-sm)' : 'none',
                    }}
                  >
                    Replace Schedule
                  </button>
                </div>

                {mode === 'merge' && mergeStats && (
                  <p className="text-[11px]" style={{ color: 'var(--ink-soft)' }}>
                    Adds <b>{mergeStats.toAdd.length}</b> new{' '}
                    {mergeStats.toAdd.length === 1 ? 'class' : 'classes'}
                    {mergeStats.skippedCount > 0
                      ? ` · skips ${mergeStats.skippedCount} duplicate${
                          mergeStats.skippedCount === 1 ? '' : 's'
                        } (same day, start time & subject)`
                      : ''}
                    .
                  </p>
                )}

                {mode === 'replace' && (
                  <p
                    className="text-[11px] font-medium"
                    style={{ color: confirmReplace ? 'var(--terra)' : 'var(--ink-soft)' }}
                  >
                    {confirmReplace
                      ? 'Confirm: this will replace all weekly class slots in the current semester. Existing attendance logs are kept.'
                      : 'Replaces current weekly class slots with the imported CSV (you will be asked to confirm).'}
                  </p>
                )}
              </div>
            )}
          </section>

          {/* Section B — Template, Prebuilt Sheets & Format Preview */}
          <section
            className="min-w-0 space-y-2 overflow-hidden rounded-[13px] p-2.5"
            style={{
              background: 'var(--honey-bg)',
              border: '1.6px dashed var(--border)',
            }}
          >
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <a
                href={SCHEDULE_TEMPLATE_SHEET_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="sk-btn inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-[9px] px-2.5 py-1.5 text-[11px] font-bold no-underline"
                style={{
                  background: 'var(--surface)',
                  color: 'var(--ink)',
                }}
              >
                <span>Open Template</span>
                <ExternalLink className="h-3 w-3 shrink-0" />
              </a>
              <a
                href="https://drive.google.com/drive/folders/1ADP2-O8ArTOsq8kEWwCGyckiTKqiipg_?usp=drive_link"
                target="_blank"
                rel="noopener noreferrer"
                className="sk-btn inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-[9px] px-2.5 py-1.5 text-[11px] font-bold no-underline"
                style={{
                  background: 'var(--surface-2)',
                  color: 'var(--ink)',
                }}
              >
                <span>Prebuilt Sheets</span>
                <ExternalLink className="h-3 w-3 shrink-0" />
              </a>
            </div>

            <div
              className="w-full min-w-0 overflow-x-auto rounded-[9px]"
              style={{
                background: 'var(--surface)',
                border: '1.4px solid var(--border-soft)',
              }}
            >
              <table className="w-full min-w-[380px] border-collapse text-left text-[10.5px] leading-tight">
                <thead>
                  <tr
                    style={{
                      background: 'var(--surface-2)',
                      color: 'var(--muted)',
                      borderBottom: '1.2px solid var(--border-soft)',
                    }}
                  >
                    {['Day', 'Start', 'End', 'Subject', 'Code', 'Type', 'Room'].map((h) => (
                      <th key={h} className="px-2 py-1 font-bold uppercase tracking-wide whitespace-nowrap">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr style={{ color: 'var(--ink)' }}>
                    {['Mon', '10:00', '10:55', 'DBMS', 'CS2003', 'class', 'L105'].map((v) => (
                      <td key={v} className="tabular px-2 py-1 font-medium whitespace-nowrap">
                        {v}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>

            <p className="m-0 text-[10.5px] font-semibold" style={{ color: 'var(--muted)' }}>
              Google Sheet → File → Download → .csv
            </p>
          </section>

          {/* Actions */}
          <div className="flex min-w-0 flex-wrap items-center justify-end gap-2 pt-0.5">
            <button
              type="button"
              onClick={() => handleOpenChange(false)}
              className="sk-btn px-3.5 py-2 text-[12px]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!canConfirm || submitting}
              onClick={handleSubmit}
              className={`sk-btn px-4 py-2 text-[12px] ${
                mode === 'replace' && confirmReplace ? '' : 'sk-btn-sage'
              }`}
              style={
                mode === 'replace' && confirmReplace
                  ? {
                      background: 'var(--terra)',
                      color: '#FFFFFF',
                    }
                  : undefined
              }
            >
              {submitting
                ? 'Importing…'
                : mode === 'replace'
                ? confirmReplace
                  ? 'Confirm Replace'
                  : 'Replace Schedule'
                : mergeStats
                ? `Import ${mergeStats.toAdd.length} New`
                : 'Import Schedule'}
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
