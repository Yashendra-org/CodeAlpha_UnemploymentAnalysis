import React, { useEffect, useMemo, useState } from 'react';
import JSZip from 'jszip';
import { Check, Copy, Download, FileCode, FolderArchive } from 'lucide-react';
import type { RepoFileEntry } from '../types/analysis.ts';
import { downloadTextFile } from '../utils/exportChart.ts';

const CATEGORIES: Array<RepoFileEntry['category'] | 'All'> = [
  'All',
  'Python Analysis',
  'Django Backend',
  'ML Pipeline',
  'Root & DevOps',
  'Docs & Tests',
];

export function RepoExplorerView() {
  const [files, setFiles] = useState<RepoFileEntry[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [activeCategory, setActiveCategory] = useState<RepoFileEntry['category'] | 'All'>('All');
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [fileContent, setFileContent] = useState<string>('');
  const [loadingFile, setLoadingFile] = useState(false);
  const [copied, setCopied] = useState(false);
  const [zipping, setZipping] = useState(false);
  const [zipError, setZipError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/repo/files')
      .then((r) => r.json())
      .then((data) => {
        if (!active) return;
        const list: RepoFileEntry[] = Array.isArray(data.files) ? data.files : [];
        setFiles(list);
        const preferred = list.find((f) => f.path === 'main.py') ?? list[0];
        if (preferred) setSelectedPath(preferred.path);
      })
      .finally(() => {
        if (active) setLoadingList(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!selectedPath) return;
    let active = true;
    setLoadingFile(true);
    fetch(`/api/repo/file?path=${encodeURIComponent(selectedPath)}`)
      .then((r) => r.json())
      .then((data) => {
        if (!active) return;
        setFileContent(typeof data.content === 'string' ? data.content : '');
      })
      .catch(() => {
        if (active) setFileContent('Unable to read file.');
      })
      .finally(() => {
        if (active) setLoadingFile(false);
      });
    return () => {
      active = false;
    };
  }, [selectedPath]);

  const filteredFiles = useMemo(
    () =>
      activeCategory === 'All'
        ? files
        : files.filter((f) => f.category === activeCategory),
    [files, activeCategory],
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(fileContent);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // clipboard blocked
    }
  };

  const handleDownloadZip = async () => {
    setZipping(true);
    setZipError(null);
    try {
      const zip = new JSZip();
      for (const entry of files) {
        const res = await fetch(`/api/repo/file?path=${encodeURIComponent(entry.path)}`);
        if (!res.ok) continue;
        const data = await res.json();
        if (typeof data.content === 'string') {
          zip.file(entry.path, data.content);
        }
      }
      const blob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'india-unemployment-python-django-ml.zip';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      setZipError('Could not package project archive. Please retry.');
    } finally {
      setZipping(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white px-6 py-5 sm:flex-row sm:items-center">
        <div>
          <div className="text-xs text-slate-500 tabular-nums">
            {files.length} scaffolded files across Python analysis, Django backend, ML pipeline, and root config
          </div>
          <h2 className="mt-1 text-xl font-semibold text-slate-900">Python, Django & ML project files</h2>
          <p className="mt-1 text-sm text-slate-600">
            Browse every requested root file, standalone Python script, Django module, and ML pipeline artifact, or download the full project bundle as a zip archive.
          </p>
        </div>
        <button
          type="button"
          disabled={zipping || files.length === 0}
          onClick={handleDownloadZip}
          className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-800 disabled:opacity-60"
        >
          <FolderArchive className="h-4 w-4" />
          {zipping ? 'Packaging zip…' : 'Download full zip'}
        </button>
      </div>

      {zipError && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {zipError}
        </div>
      )}

      <div className="flex flex-wrap gap-1 rounded-lg bg-slate-200/70 p-1">
        {CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setActiveCategory(cat)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
              activeCategory === cat ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      <div className="grid min-h-[540px] overflow-hidden rounded-xl border border-slate-200 bg-white lg:grid-cols-[310px_1fr]">
        {/* File list */}
        <div className="max-h-[600px] overflow-y-auto border-b border-slate-200 bg-slate-50/50 lg:border-b-0 lg:border-r">
          {loadingList ? (
            <div className="p-5 text-xs text-slate-500">Loading project files…</div>
          ) : filteredFiles.length === 0 ? (
            <div className="p-5 text-xs text-slate-500">No files in this category.</div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {filteredFiles.map((file) => {
                const isActive = file.path === selectedPath;
                return (
                  <li key={file.path}>
                    <button
                      type="button"
                      onClick={() => setSelectedPath(file.path)}
                      className={`flex w-full items-center justify-between gap-2 px-4 py-2.5 text-left transition-colors ${
                        isActive ? 'bg-blue-50 text-blue-900' : 'text-slate-700 hover:bg-slate-100/80'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <FileCode className={`h-3.5 w-3.5 shrink-0 ${isActive ? 'text-blue-700' : 'text-slate-400'}`} />
                        <span className="truncate font-mono text-xs">{file.path}</span>
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-slate-400 tabular-nums">
                        {file.sizeBytes >= 1024 ? `${(file.sizeBytes / 1024).toFixed(1)}k` : `${file.sizeBytes}B`}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* File content viewer */}
        <div className="flex min-w-0 flex-col">
          <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-3">
            <span className="truncate font-mono text-xs font-medium text-slate-800">
              {selectedPath ?? 'Select a file'}
            </span>
            {selectedPath && (
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-teal-700" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
                <button
                  type="button"
                  onClick={() => downloadTextFile(selectedPath.split('/').pop() || 'file.txt', fileContent)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  Save
                </button>
              </div>
            )}
          </div>
          <div className="max-h-[550px] flex-1 overflow-auto bg-[#0F172A] p-5 text-[#E2E8F0]">
            {loadingFile ? (
              <div className="font-mono text-xs text-slate-400">Reading file…</div>
            ) : (
              <pre className="font-mono text-xs leading-relaxed">
                <code>{fileContent}</code>
              </pre>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
