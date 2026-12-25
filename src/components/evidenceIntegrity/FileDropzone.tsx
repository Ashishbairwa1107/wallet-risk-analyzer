import { DragEvent, useRef, useState } from 'react';
import { FileCheck2, UploadCloud, X } from 'lucide-react';
import {
  ALLOWED_EVIDENCE_EXTENSIONS,
  DEFAULT_MAX_FILE_BYTES,
  formatEvidenceSize,
} from '@/services/evidenceIntegrityService';

interface FileDropzoneProps {
  selectedFile: File | null;
  onFileSelect: (file: File | null) => void;
  onValidationError?: (message: string) => void;
  disabled?: boolean;
  label?: string;
  helperText?: string;
  allowedExtensions?: string[];
  maxFileBytes?: number;
  strictExtensionCheck?: boolean;
}

export function FileDropzone({
  selectedFile,
  onFileSelect,
  onValidationError,
  disabled = false,
  label = 'Upload Evidence File',
  helperText,
  allowedExtensions = ALLOWED_EVIDENCE_EXTENSIONS,
  maxFileBytes = DEFAULT_MAX_FILE_BYTES,
  strictExtensionCheck = true,
}: FileDropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const validateAndPick = (file: File | null) => {
    if (!file) return;
    if (file.size <= 0) {
      onValidationError?.('The selected file is empty (0 bytes).');
      return;
    }
    if (file.size > maxFileBytes) {
      onValidationError?.(
        `File exceeds maximum allowed size (${formatEvidenceSize(maxFileBytes)}).`
      );
      return;
    }
    if (strictExtensionCheck) {
      const lower = file.name.toLowerCase();
      const validExt = allowedExtensions.some((ext) => lower.endsWith(ext));
      if (!validExt) {
        onValidationError?.(
          `Unsupported file type. Allowed formats: ${allowedExtensions.join(', ').toUpperCase()}`
        );
        return;
      }
    }
    onValidationError?.('');
    onFileSelect(file);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragging(false);
    if (disabled) return;
    const file = e.dataTransfer.files?.[0] || null;
    validateAndPick(file);
  };

  return (
    <div className="space-y-1.5">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        onClick={() => {
          if (!disabled) inputRef.current?.click();
        }}
        role="button"
        tabIndex={disabled ? -1 : 0}
        onKeyDown={(e) => {
          if (!disabled && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        className={`relative flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-8 text-center transition ${
          dragging
            ? 'border-[#FFC400] bg-amber-50/80 dark:bg-amber-950/20'
            : selectedFile
              ? 'border-emerald-400/80 bg-emerald-50/50 dark:border-emerald-500/40 dark:bg-emerald-950/15'
              : 'border-slate-300 bg-slate-50/70 hover:border-[#FFC400] hover:bg-amber-50/40 dark:border-[#263654] dark:bg-[#0D1526] dark:hover:border-amber-400/60'
        } ${disabled ? 'cursor-not-allowed opacity-60' : ''}`}
      >
        <input
          ref={inputRef}
          type="file"
          className="hidden"
          disabled={disabled}
          accept={strictExtensionCheck ? allowedExtensions.join(',') : undefined}
          onChange={(e) => {
            const file = e.target.files?.[0] || null;
            validateAndPick(file);
            e.target.value = '';
          }}
        />

        {selectedFile ? (
          <div className="flex w-full max-w-md items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-white px-4 py-3 text-left shadow-sm dark:border-emerald-500/30 dark:bg-[#131E34]">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                <FileCheck2 className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                  {selectedFile.name}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {formatEvidenceSize(selectedFile.size)} · Ready for server-side SHA-256 hashing
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onFileSelect(null);
              }}
              aria-label="Remove selected file"
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/15"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <>
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FFC400]/20 text-amber-700 dark:bg-[#FFC400]/15 dark:text-amber-300">
              <UploadCloud className="h-6 w-6" />
            </div>
            <p className="mt-3 text-sm font-bold text-slate-900 dark:text-white">{label}</p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {helperText || 'Drag & drop a file here, or click to browse'}
            </p>
            <p className="mt-2 rounded-full bg-white px-3 py-1 text-[10px] font-semibold text-slate-500 shadow-sm dark:bg-[#131E34] dark:text-slate-400">
              {strictExtensionCheck
                ? `Supported: ${allowedExtensions.map((e) => e.replace('.', '').toUpperCase()).join(', ')} · Max ${formatEvidenceSize(maxFileBytes)}`
                : `Max file size: ${formatEvidenceSize(maxFileBytes)} · SHA-256 calculated on server`}
            </p>
          </>
        )}
      </div>
    </div>
  );
}
