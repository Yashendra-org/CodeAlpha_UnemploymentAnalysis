import React, { useRef, useState } from 'react';
import { FileSpreadsheet, Upload, X } from 'lucide-react';
import type { DatasetSummary } from '../types/analysis.ts';

interface UploadModalProps {
  open: boolean;
  token: string | null;
  onClose: () => void;
  onUploaded: (dataset: DatasetSummary) => void;
  onRequireAuth: () => void;
}

export function UploadModal({ open, token, onClose, onUploaded, onRequireAuth }: UploadModalProps) {
  const [name, setName] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const addFiles = (incoming: FileList | null) => {
    if (!incoming) return;
    const csvFiles = Array.from(incoming).filter((f) => f.name.toLowerCase().endsWith('.csv'));
    if (csvFiles.length === 0) {
      setError('Please select one or more .csv files.');
      return;
    }
    setError(null);
    setFiles((prev) => {
      const merged = [...prev];
      for (const f of csvFiles) {
        if (!merged.some((existing) => existing.name === f.name && existing.size === f.size) && merged.length < 5) {
          merged.push(f);
        }
      }
      return merged;
    });
  };

  const removeFile = (index: number) => {
    setFiles((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) {
      onClose();
      onRequireAuth();
      return;
    }
    if (files.length === 0) {
      setError('Select at least one CSV file to inspect.');
      return;
    }

    setUploading(true);
    setError(null);
    try {
      const formData = new FormData();
      if (name.trim()) formData.append('name', name.trim());
      for (const f of files) {
        formData.append('files', f);
      }

      const res = await fetch('/api/datasets', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: formData,
      });
      const data = await res.json();
      if (res.status === 401) {
        setUploading(false);
        onClose();
        onRequireAuth();
        return;
      }
      if (!res.ok) {
        setError(data?.error || 'Could not inspect the uploaded files.');
        setUploading(false);
        return;
      }

      onUploaded(data.dataset);
      setName('');
      setFiles([]);
      setError(null);
      onClose();
    } catch {
      setError('Network error while uploading CSV files.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 px-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-modal-title"
    >
      <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="upload-modal-title" className="text-lg font-semibold text-slate-900">
              Add CSV dataset for inspection
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Files are inspected raw first (headers, types, date range, missing values, duplicates, and stray spaces). Analysis runs only after you give the OK.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close upload dialog"
            className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label htmlFor="dataset-name" className="block text-sm font-medium text-slate-700">
              Dataset label (optional)
            </label>
            <input
              id="dataset-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., CMIE India Unemployment 2019–2020"
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition-colors focus:border-blue-700 focus:ring-2 focus:ring-blue-700/15"
            />
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              addFiles(e.dataTransfer.files);
            }}
            onClick={() => inputRef.current?.click()}
            className={`cursor-pointer rounded-xl border border-dashed px-6 py-8 text-center transition-colors ${
              dragOver
                ? 'border-blue-600 bg-blue-50/70'
                : 'border-slate-300 bg-slate-50/70 hover:border-slate-400 hover:bg-slate-50'
            }`}
          >
            <Upload className="mx-auto h-6 w-6 text-slate-500" />
            <p className="mt-2.5 text-sm font-medium text-slate-800">
              Drop India unemployment CSV file(s) here, or click to browse
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Up to 5 CSV files · 10 MB max per file · Headers and whitespace preserved during inspection
            </p>
            <input
              ref={inputRef}
              type="file"
              accept=".csv,text/csv"
              multiple
              className="hidden"
              onChange={(e) => addFiles(e.target.files)}
            />
          </div>

          {files.length > 0 && (
            <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
              {files.map((f, idx) => (
                <li key={`${f.name}-${idx}`} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <FileSpreadsheet className="h-4 w-4 shrink-0 text-blue-700" />
                    <span className="truncate font-mono text-xs text-slate-800">{f.name}</span>
                    <span className="shrink-0 text-xs text-slate-500 tabular-nums">
                      {(f.size / 1024).toFixed(1)} KB
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeFile(idx)}
                    aria-label={`Remove ${f.name}`}
                    className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg px-4 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={uploading || files.length === 0}
              className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-800 disabled:opacity-60"
            >
              {uploading ? 'Inspecting files…' : 'Upload & inspect first'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
