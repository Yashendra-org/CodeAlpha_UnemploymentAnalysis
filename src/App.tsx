import React, { useCallback, useEffect, useState } from 'react';
import { ArrowRight, FileSpreadsheet, Lock, LogOut, Trash2, Upload } from 'lucide-react';
import { AnalysisView } from './components/AnalysisView.tsx';
import { AuthModal } from './components/AuthModal.tsx';
import { InsightsView } from './components/InsightsView.tsx';
import { InspectionView } from './components/InspectionView.tsx';
import { RepoExplorerView } from './components/RepoExplorerView.tsx';
import { UploadModal } from './components/UploadModal.tsx';
import type { AuthUser, DatasetSummary } from './types/analysis.ts';

type ActiveTab = 'datasets' | 'inspection' | 'analysis' | 'insights' | 'files';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('datasets');
  // Session token and user stay strictly in React memory (never persisted in localStorage)
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(null);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);

  const [datasets, setDatasets] = useState<DatasetSummary[]>([]);
  const [loadingDatasets, setLoadingDatasets] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [approving, setApproving] = useState(false);
  const [approveError, setApproveError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const fetchDatasets = useCallback(async () => {
    setLoadingDatasets(true);
    try {
      const res = await fetch('/api/datasets');
      if (res.ok) {
        const data = await res.json();
        const list: DatasetSummary[] = Array.isArray(data.datasets) ? data.datasets : [];
        setDatasets(list);
        setSelectedId((prev) => {
          if (prev && list.some((d) => d.id === prev)) return prev;
          return list[0]?.id ?? null;
        });
      }
    } finally {
      setLoadingDatasets(false);
    }
  }, []);

  useEffect(() => {
    fetchDatasets();
  }, [fetchDatasets]);

  const selectedDataset = datasets.find((d) => d.id === selectedId) ?? null;

  const handleOpenUpload = () => {
    if (!user || !token) {
      setAuthModalOpen(true);
      return;
    }
    setUploadModalOpen(true);
  };

  const handleAuthenticated = (authedUser: AuthUser, accessToken: string) => {
    setUser(authedUser);
    setToken(accessToken);
  };

  const handleSignOut = () => {
    setUser(null);
    setToken(null);
    setUploadModalOpen(false);
  };

  const handleUploaded = (dataset: DatasetSummary) => {
    setDatasets((prev) => [dataset, ...prev]);
    setSelectedId(dataset.id);
    setApproveError(null);
    // Always route to Inspection first so user reviews raw data before approving analysis
    setActiveTab('inspection');
  };

  const handleApproveDataset = async () => {
    if (!selectedDataset || !token) {
      setAuthModalOpen(true);
      return;
    }
    setApproving(true);
    setApproveError(null);
    try {
      const res = await fetch(`/api/datasets/${selectedDataset.id}/approve`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      const data = await res.json();
      if (res.status === 401) {
        setAuthModalOpen(true);
        return;
      }
      if (!res.ok) {
        setApproveError(data?.error || 'Could not run analysis on this dataset.');
        return;
      }
      const updated: DatasetSummary = data.dataset;
      setDatasets((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
      setActiveTab('analysis');
    } catch {
      setApproveError('Network error while running analysis.');
    } finally {
      setApproving(false);
    }
  };

  const handleDeleteDataset = async (id: string) => {
    if (!token) {
      setAuthModalOpen(true);
      return;
    }
    setDeletingId(id);
    try {
      const res = await fetch(`/api/datasets/${id}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      if (res.ok) {
        setDatasets((prev) => {
          const next = prev.filter((d) => d.id !== id);
          if (selectedId === id) setSelectedId(next[0]?.id ?? null);
          return next;
        });
      }
    } finally {
      setDeletingId(null);
    }
  };

  const navItems: Array<{ id: ActiveTab; label: string }> = [
    { id: 'datasets', label: 'Datasets' },
    { id: 'inspection', label: 'Inspection' },
    { id: 'analysis', label: 'Analysis' },
    { id: 'insights', label: 'Insights' },
    { id: 'files', label: 'Project Files' },
  ];

  return (
    <div className="min-h-screen bg-[#F6F7F9] text-[#0F172A]">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-[1280px] items-center justify-between gap-8 px-5 sm:px-8">
          {/* Zone 1: Single-line brand wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('datasets')}
            className="whitespace-nowrap shrink-0 font-display text-base font-bold tracking-tight text-slate-900"
          >
            India Labour Observatory
          </button>

          {/* Zone 2: 5 concise single-line text nav links */}
          <nav className="hidden items-center gap-6 md:flex">
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`relative py-1 text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
                    isActive ? 'text-slate-900' : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                  {isActive && (
                    <span className="absolute inset-x-0 -bottom-[20px] h-[2px] bg-blue-700" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="flex shrink-0 items-center gap-3">
            {user ? (
              <button
                type="button"
                onClick={handleSignOut}
                title={`Signed in as ${user.email}`}
                className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50"
              >
                <span className="max-w-[110px] truncate">{user.name}</span>
                <LogOut className="h-3.5 w-3.5 text-slate-500" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="whitespace-nowrap shrink-0 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-800"
              >
                Sign in
              </button>
            )}
          </div>
        </div>

        {/* Compact mobile navigation row */}
        <div className="flex overflow-x-auto border-t border-slate-100 px-4 md:hidden">
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`whitespace-nowrap shrink-0 border-b-2 px-3 py-2.5 text-xs font-medium ${
                  isActive ? 'border-blue-700 text-slate-900' : 'border-transparent text-slate-500'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-[1280px] px-5 py-8 sm:px-8 sm:py-10">
        {activeTab === 'datasets' && (
          <div className="space-y-8">
            {/* Hero / Workbench Overview */}
            <section className="flex flex-col justify-between gap-6 border-b border-slate-200 pb-8 lg:flex-row lg:items-end">
              <div className="max-w-2xl">
                <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
                  India unemployment inspection and policy analysis
                </h1>
                <p className="mt-3 text-base leading-relaxed text-slate-600">
                  Upload Indian unemployment CSV files to inspect headers, types, date ranges, missing values, duplicates, and stray whitespace first. Cleaning, pre/post 25 March 2020 comparisons, state and rural/urban breakdowns, and seasonality checks execute only after you give the OK.
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleOpenUpload}
                  className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-800"
                >
                  {user ? <Upload className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
                  {user ? 'Add CSV dataset' : 'Sign in to add dataset'}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('files')}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50"
                >
                  Python, Django & ML files
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </section>

            {/* Dataset Registry */}
            <section className="space-y-4">
              <div className="flex items-baseline justify-between gap-4">
                <h2 className="text-base font-semibold text-slate-900">Uploaded datasets</h2>
                <span className="text-xs text-slate-500 tabular-nums">
                  {datasets.length} record{datasets.length === 1 ? '' : 's'}
                </span>
              </div>

              {loadingDatasets ? (
                <div className="rounded-xl border border-slate-200 bg-white px-6 py-10 text-sm text-slate-500">
                  Loading dataset registry…
                </div>
              ) : datasets.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-white px-6 py-12">
                  <div className="mx-auto max-w-xl text-center">
                    <FileSpreadsheet className="mx-auto h-7 w-7 text-slate-400" />
                    <h3 className="mt-3 text-base font-semibold text-slate-900">
                      No CSV files uploaded yet
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-slate-600">
                      No attached CSV files were present in the project folder, so no synthetic figures are shown. Sign in to upload your India unemployment CSV file(s) (e.g. containing <span className="font-mono text-xs text-slate-800">Region</span>, <span className="font-mono text-xs text-slate-800">Date</span>, <span className="font-mono text-xs text-slate-800">Estimated Unemployment Rate (%)</span>, <span className="font-mono text-xs text-slate-800">Estimated Employed</span>, and optional <span className="font-mono text-xs text-slate-800">Area</span>).
                    </p>
                    <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                      <button
                        type="button"
                        onClick={handleOpenUpload}
                        className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-800"
                      >
                        {user ? <Upload className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
                        {user ? 'Upload CSV dataset' : 'Sign in to add dataset'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab('files')}
                        className="whitespace-nowrap rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
                      >
                        Browse main.py & Django scaffold
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[720px] border-collapse text-left text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-600">
                          <th className="px-5 py-3">Dataset</th>
                          <th className="px-4 py-3">Files</th>
                          <th className="px-4 py-3 text-right">Raw rows</th>
                          <th className="px-4 py-3">Owner</th>
                          <th className="px-4 py-3">Stage</th>
                          <th className="px-5 py-3 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {datasets.map((ds) => {
                          const isSelected = ds.id === selectedId;
                          const isOwner = user !== null && user.id === ds.ownerId;
                          return (
                            <tr
                              key={ds.id}
                              className={`transition-colors ${isSelected ? 'bg-blue-50/40' : 'hover:bg-slate-50/70'}`}
                            >
                              <td className="px-5 py-3.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedId(ds.id);
                                    setActiveTab(ds.status === 'analyzed' ? 'analysis' : 'inspection');
                                  }}
                                  className="text-left font-medium text-slate-900 hover:text-blue-700"
                                >
                                  {ds.name}
                                </button>
                                <div className="mt-0.5 text-xs text-slate-500 tabular-nums">
                                  Uploaded {ds.uploadedAt.slice(0, 10)}
                                </div>
                              </td>
                              <td className="px-4 py-3.5 font-mono text-xs text-slate-600">
                                {ds.fileNames.join(', ')}
                              </td>
                              <td className="px-4 py-3.5 text-right font-mono text-xs text-slate-800 tabular-nums">
                                {ds.totalRowsRaw.toLocaleString()}
                              </td>
                              <td className="px-4 py-3.5 text-xs text-slate-600">{ds.ownerName}</td>
                              <td className="px-4 py-3.5 text-xs font-medium">
                                <span className={ds.status === 'analyzed' ? 'text-teal-800' : 'text-amber-800'}>
                                  {ds.status === 'analyzed' ? 'Analyzed' : 'Awaiting OK'}
                                </span>
                              </td>
                              <td className="px-5 py-3.5 text-right">
                                <div className="inline-flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedId(ds.id);
                                      setActiveTab('inspection');
                                    }}
                                    className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                                  >
                                    Inspect
                                  </button>
                                  {ds.status === 'analyzed' && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSelectedId(ds.id);
                                        setActiveTab('analysis');
                                      }}
                                      className="rounded-md bg-blue-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-blue-800"
                                    >
                                      Analyze
                                    </button>
                                  )}
                                  {isOwner && (
                                    <button
                                      type="button"
                                      disabled={deletingId === ds.id}
                                      onClick={() => handleDeleteDataset(ds.id)}
                                      aria-label={`Delete ${ds.name}`}
                                      className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </section>

            {/* Methodology Steps */}
            <section className="grid gap-6 border-t border-slate-200 pt-8 md:grid-cols-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">01. Inspect raw files first</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                  Every uploaded CSV is parsed without stripping headers so stray leading or trailing spaces in column names and cell values are surfaced before any cleaning occurs.
                </p>
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-900">02. Approve before analyzing</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                  Review inferred types, date span, missing values, and raw vs. trimmed duplicates. Analysis runs only after the dataset owner explicitly clicks OK.
                </p>
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-900">03. Python, Django & ML code</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                  Open the Project Files tab to inspect or download the standalone <span className="font-mono text-xs">main.py</span> pipeline, Django REST backend, ML directory scaffold, and DevOps root files.
                </p>
              </div>
            </section>
          </div>
        )}

        {activeTab === 'inspection' &&
          (selectedDataset ? (
            <InspectionView
              dataset={selectedDataset}
              currentUser={user}
              approving={approving}
              approveError={approveError}
              onApprove={handleApproveDataset}
              onOpenAnalysis={() => setActiveTab('analysis')}
              onRequireAuth={() => setAuthModalOpen(true)}
            />
          ) : (
            <div className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center">
              <h2 className="text-lg font-semibold text-slate-900">No dataset selected</h2>
              <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
                Sign in and upload an India unemployment CSV file to inspect columns, types, missing values, duplicates, and stray spaces.
              </p>
              <button
                type="button"
                onClick={handleOpenUpload}
                className="mt-5 inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800"
              >
                {user ? <Upload className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
                {user ? 'Add CSV dataset' : 'Sign in to add dataset'}
              </button>
            </div>
          ))}

        {activeTab === 'analysis' &&
          (selectedDataset ? (
            <AnalysisView dataset={selectedDataset} />
          ) : (
            <div className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center">
              <h2 className="text-lg font-semibold text-slate-900">No analyzed dataset available</h2>
              <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
                Upload a CSV file, inspect the raw schema report, and approve it to unlock trend charts, pre/post 25 March 2020 comparisons, state breakdowns, and seasonality checks.
              </p>
            </div>
          ))}

        {activeTab === 'insights' &&
          (selectedDataset ? (
            <InsightsView
              dataset={selectedDataset}
              onOpenAnalysis={() => setActiveTab('analysis')}
            />
          ) : (
            <div className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center">
              <h2 className="text-lg font-semibold text-slate-900">Policy insights require run data</h2>
              <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
                Insights are computed strictly from actual uploaded and approved CSV runs—never from placeholder values.
              </p>
            </div>
          ))}

        {activeTab === 'files' && <RepoExplorerView />}
      </main>

      <footer className="mt-16 border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-[1280px] flex-col items-start justify-between gap-2 px-5 py-6 text-xs text-slate-500 sm:flex-row sm:items-center sm:px-8">
          <span>India Labour Observatory · Dataset uploads require sign-in</span>
          <span>Lockdown cutoff reference: 25 March 2020</span>
        </div>
      </footer>

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={handleAuthenticated}
      />

      <UploadModal
        open={uploadModalOpen}
        token={token}
        onClose={() => setUploadModalOpen(false)}
        onUploaded={handleUploaded}
        onRequireAuth={() => setAuthModalOpen(true)}
      />
    </div>
  );
}
