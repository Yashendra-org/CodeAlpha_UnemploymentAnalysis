import React, { useMemo, useRef, useState } from 'react';
import { ArrowUpDown, Download, ImageDown, Search } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { DatasetSummary, StateBreakdownRow } from '../types/analysis.ts';
import { downloadTextFile, exportChartContainerToPng } from '../utils/exportChart.ts';

interface AnalysisViewProps {
  dataset: DatasetSummary;
}

type SortKey = 'meanRate' | 'preMeanRate' | 'postMeanRate' | 'deltaPoints' | 'maxRate' | 'region';

export function AnalysisView({ dataset }: AnalysisViewProps) {
  const analysis = dataset.analysis;
  const trendChartRef = useRef<HTMLDivElement | null>(null);
  const lockdownChartRef = useRef<HTMLDivElement | null>(null);
  const stateChartRef = useRef<HTMLDivElement | null>(null);
  const areaChartRef = useRef<HTMLDivElement | null>(null);
  const seasonChartRef = useRef<HTMLDivElement | null>(null);

  const [showWeighted, setShowWeighted] = useState(true);
  const [showAreaOverlay, setShowAreaOverlay] = useState(false);
  const [stateSearch, setStateSearch] = useState('');
  const [areaFilter, setAreaFilter] = useState<'all' | 'rural' | 'urban'>('all');
  const [sortKey, setSortKey] = useState<SortKey>('meanRate');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const filteredStates = useMemo(() => {
    if (!analysis) return [];
    const q = stateSearch.trim().toLowerCase();
    const rows = analysis.stateBreakdown.filter((r) =>
      q ? r.region.toLowerCase().includes(q) : true,
    );
    const valOf = (row: StateBreakdownRow): number | string => {
      if (areaFilter === 'rural' && sortKey === 'meanRate') return row.ruralMeanRate ?? -1;
      if (areaFilter === 'urban' && sortKey === 'meanRate') return row.urbanMeanRate ?? -1;
      return row[sortKey] ?? (sortKey === 'region' ? '' : -9999);
    };
    return [...rows].sort((a, b) => {
      const av = valOf(a);
      const bv = valOf(b);
      if (typeof av === 'string' && typeof bv === 'string') {
        return sortDir === 'asc' ? av.localeCompare(bv) : bv.localeCompare(av);
      }
      return sortDir === 'asc' ? Number(av) - Number(bv) : Number(bv) - Number(av);
    });
  }, [analysis, stateSearch, areaFilter, sortKey, sortDir]);

  if (!analysis) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center">
        <h2 className="text-lg font-semibold text-slate-900">Waiting for inspection approval</h2>
        <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
          Review the column audit, missing values, duplicates, and stray whitespace in the Inspection tab, then click OK to run the analysis.
        </p>
      </div>
    );
  }

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    else {
      setSortKey(key);
      setSortDir(key === 'region' ? 'asc' : 'desc');
    }
  };

  const lockdownCompareData = [
    {
      period: 'Pre-lockdown',
      simpleMean: analysis.preLockdown.meanRate,
      weightedMean: analysis.preLockdown.weightedMeanRate,
      median: analysis.preLockdown.medianRate,
    },
    {
      period: 'Post-lockdown',
      simpleMean: analysis.postLockdown.meanRate,
      weightedMean: analysis.postLockdown.weightedMeanRate,
      median: analysis.postLockdown.medianRate,
    },
  ].filter((d) => d.simpleMean !== null);

  const topStatesBarData = filteredStates.slice(0, 15).map((r) => ({
    region: r.region.length > 18 ? `${r.region.slice(0, 17)}…` : r.region,
    fullRegion: r.region,
    rate:
      areaFilter === 'rural'
        ? r.ruralMeanRate
        : areaFilter === 'urban'
        ? r.urbanMeanRate
        : r.meanRate,
  })).filter((d) => d.rate !== null);

  // Locate month label closest to 25 March 2020 for ReferenceLine
  const cutoffMonthLabel = analysis.monthlyTrend.find((m) => m.monthKey >= '2020-03')?.label;

  const safeSlug = dataset.name.replace(/[^\w\-]/g, '_').slice(0, 50) || 'india_unemployment';

  return (
    <div className="space-y-8">
      {/* Header + Export Bar */}
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white px-6 py-5 lg:flex-row lg:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums">
            <span>{analysis.dateRange.minDate} to {analysis.dateRange.maxDate}</span>
            <span aria-hidden="true">·</span>
            <span>{analysis.dateRange.distinctMonths} months</span>
            <span aria-hidden="true">·</span>
            <span>{analysis.rowsAfterCleaning.toLocaleString()} cleaned rows (from {analysis.rowsBeforeCleaning.toLocaleString()})</span>
          </div>
          <h2 className="mt-1 text-xl font-semibold text-slate-900">{dataset.name}</h2>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <a
            href={`/api/datasets/${dataset.id}/cleaned.csv`}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" />
            Cleaned CSV
          </a>
          <button
            type="button"
            onClick={() =>
              downloadTextFile(
                `${safeSlug}_analysis.json`,
                JSON.stringify(analysis, null, 2),
                'application/json',
              )
            }
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" />
            Report JSON
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white lg:grid-cols-4 lg:divide-x lg:divide-y-0">
        <div className="px-6 py-5">
          <div className="text-xs text-slate-500">Simple state mean</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {analysis.nationalMeanSimple.toFixed(2)}%
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            Median {analysis.nationalMedian.toFixed(2)}% · Unweighted
          </div>
        </div>
        <div className="px-6 py-5">
          <div className="text-xs text-slate-500">
            {analysis.nationalMeanWeighted !== null ? 'Implied LF-weighted mean' : 'Distinct states / regions'}
          </div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {analysis.nationalMeanWeighted !== null
              ? `${analysis.nationalMeanWeighted.toFixed(2)}%`
              : analysis.stateBreakdown.length}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {analysis.nationalMeanWeighted !== null
              ? 'Weighted via Estimated Employed'
              : 'No employment count column'}
          </div>
        </div>
        <div className="px-6 py-5">
          <div className="text-xs text-slate-500">Pre → Post 25 Mar 2020</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {analysis.deltaMeanPoints !== null
              ? `${analysis.deltaMeanPoints >= 0 ? '+' : ''}${analysis.deltaMeanPoints.toFixed(2)} pp`
              : 'Single period'}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {analysis.preLockdown.meanRate !== null ? `${analysis.preLockdown.meanRate.toFixed(2)}%` : '—'} →{' '}
            {analysis.postLockdown.meanRate !== null ? `${analysis.postLockdown.meanRate.toFixed(2)}%` : '—'}
          </div>
        </div>
        <div className="px-6 py-5">
          <div className="text-xs text-slate-500">Peak single reading</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-rose-700 tabular-nums">
            {analysis.nationalMax.value.toFixed(2)}%
          </div>
          <div className="mt-1 text-xs text-slate-500 truncate">
            {analysis.nationalMax.region} · {analysis.nationalMax.date}
          </div>
        </div>
      </div>

      {/* Explicit Averaging Methodology Notice */}
      <div className="rounded-xl border border-slate-200 bg-slate-50 px-6 py-4 text-sm leading-relaxed text-slate-700">
        <span className="font-semibold text-slate-900">How the national average is calculated:</span>{' '}
        {analysis.averagingMethodologyNote}
      </div>

      {/* 1. National Trend Chart */}
      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">National monthly unemployment trend</h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Unweighted mean across states per month · Vertical dashed line marks 25 March 2020
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {analysis.nationalMeanWeighted !== null && (
              <button
                type="button"
                onClick={() => setShowWeighted((v) => !v)}
                className={`rounded-md border px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  showWeighted
                    ? 'border-blue-200 bg-blue-50 text-blue-800'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                Weighted mean
              </button>
            )}
            {analysis.hasAreaColumn && (
              <button
                type="button"
                onClick={() => setShowAreaOverlay((v) => !v)}
                className={`rounded-md border px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  showAreaOverlay
                    ? 'border-teal-200 bg-teal-50 text-teal-800'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                Rural / Urban lines
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                exportChartContainerToPng(
                  trendChartRef.current,
                  `${safeSlug}_national_trend.png`,
                  'National Monthly Unemployment Rate (%) — Simple Mean Across States',
                )
              }
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 whitespace-nowrap hover:bg-slate-50"
            >
              <ImageDown className="h-3.5 w-3.5" />
              Save PNG
            </button>
          </div>
        </div>
        <div ref={trendChartRef} className="h-[360px] w-full px-4 py-5">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={analysis.monthlyTrend} margin={{ top: 12, right: 24, left: 4, bottom: 8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#475569' }} tickMargin={8} />
              <YAxis
                tickFormatter={(v) => `${v}%`}
                tick={{ fontSize: 12, fill: '#475569' }}
                width={50}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#FFFFFF',
                  borderColor: '#CBD5E1',
                  borderRadius: '8px',
                  fontSize: '12px',
                }}
                formatter={(val: unknown, name: unknown) => [
                  typeof val === 'number' ? `${val.toFixed(2)}%` : '—',
                  String(name),
                ]}
              />
              <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
              {cutoffMonthLabel && (
                <ReferenceLine
                  x={cutoffMonthLabel}
                  stroke="#BE123C"
                  strokeDasharray="5 4"
                  label={{
                    value: '25 Mar 2020',
                    position: 'insideTopRight',
                    fill: '#BE123C',
                    fontSize: 11,
                  }}
                />
              )}
              <Line
                type="monotone"
                dataKey="simpleMeanRate"
                name="Simple State Mean (%)"
                stroke="#1D4ED8"
                strokeWidth={2.5}
                dot={{ r: 3.5, fill: '#1D4ED8' }}
                activeDot={{ r: 5 }}
              />
              {showWeighted && analysis.nationalMeanWeighted !== null && (
                <Line
                  type="monotone"
                  dataKey="weightedMeanRate"
                  name="Implied LF-Weighted Mean (%)"
                  stroke="#0F172A"
                  strokeWidth={2}
                  strokeDasharray="6 3"
                  dot={{ r: 3, fill: '#0F172A' }}
                  connectNulls
                />
              )}
              {showAreaOverlay && analysis.hasAreaColumn && (
                <>
                  <Line
                    type="monotone"
                    dataKey="ruralMeanRate"
                    name="Rural Mean (%)"
                    stroke="#0F766E"
                    strokeWidth={1.75}
                    dot={false}
                    connectNulls
                  />
                  <Line
                    type="monotone"
                    dataKey="urbanMeanRate"
                    name="Urban Mean (%)"
                    stroke="#B45309"
                    strokeWidth={1.75}
                    dot={false}
                    connectNulls
                  />
                </>
              )}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* 2. Pre vs Post Lockdown + Rural/Urban split */}
      <div className={`grid gap-6 ${analysis.hasAreaColumn ? 'lg:grid-cols-2' : 'grid-cols-1'}`}>
        <section className="rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">Pre vs post-lockdown (25 Mar 2020)</h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Before cutoff: n={analysis.preLockdown.recordCount} · From cutoff: n={analysis.postLockdown.recordCount}
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                exportChartContainerToPng(
                  lockdownChartRef.current,
                  `${safeSlug}_pre_post_lockdown.png`,
                  'Pre vs Post 25 March 2020 Unemployment Rate Comparison (%)',
                )
              }
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 whitespace-nowrap hover:bg-slate-50"
            >
              <ImageDown className="h-3.5 w-3.5" />
              Save PNG
            </button>
          </div>
          <div ref={lockdownChartRef} className="h-[260px] w-full px-4 py-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={lockdownCompareData} margin={{ top: 12, right: 16, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="period" tick={{ fontSize: 12, fill: '#475569' }} />
                <YAxis tickFormatter={(v) => `${v}%`} tick={{ fontSize: 12, fill: '#475569' }} width={48} />
                <Tooltip
                  formatter={(v: unknown) => [typeof v === 'number' ? `${v.toFixed(2)}%` : '—', 'Rate']}
                  contentStyle={{ borderRadius: '8px', borderColor: '#CBD5E1', fontSize: '12px' }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="simpleMean" name="Simple Mean (%)" radius={[4, 4, 0, 0]} maxBarSize={56}>
                  {lockdownCompareData.map((entry, idx) => (
                    <Cell
                      key={entry.period}
                      fill={idx === 0 ? '#0F766E' : '#BE123C'}
                    />
                  ))}
                </Bar>
                <Bar dataKey="median" name="Median (%)" fill="#64748B" radius={[4, 4, 0, 0]} maxBarSize={56} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="grid grid-cols-2 divide-x divide-slate-200 border-t border-slate-200 text-xs">
            <div className="px-5 py-3.5">
              <div className="font-medium text-teal-800">Pre-lockdown (&lt; 25 Mar 2020)</div>
              <div className="mt-1 font-mono text-slate-800 tabular-nums">
                Mean {analysis.preLockdown.meanRate !== null ? `${analysis.preLockdown.meanRate.toFixed(2)}%` : '—'} ·
                Median {analysis.preLockdown.medianRate !== null ? `${analysis.preLockdown.medianRate.toFixed(2)}%` : '—'}
              </div>
              <div className="mt-0.5 text-slate-500 tabular-nums">
                {analysis.preLockdown.distinctMonths} months · peak {analysis.preLockdown.maxRate !== null ? `${analysis.preLockdown.maxRate.toFixed(2)}%` : '—'}
              </div>
            </div>
            <div className="px-5 py-3.5">
              <div className="font-medium text-rose-800">Post-lockdown (≥ 25 Mar 2020)</div>
              <div className="mt-1 font-mono text-slate-800 tabular-nums">
                Mean {analysis.postLockdown.meanRate !== null ? `${analysis.postLockdown.meanRate.toFixed(2)}%` : '—'} ·
                Median {analysis.postLockdown.medianRate !== null ? `${analysis.postLockdown.medianRate.toFixed(2)}%` : '—'}
              </div>
              <div className="mt-0.5 text-slate-500 tabular-nums">
                {analysis.postLockdown.distinctMonths} months · peak {analysis.postLockdown.maxRate !== null ? `${analysis.postLockdown.maxRate.toFixed(2)}%` : '—'}
              </div>
            </div>
          </div>
        </section>

        {analysis.hasAreaColumn && (
          <section className="rounded-xl border border-slate-200 bg-white">
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900">Rural vs Urban breakdown</h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Average rate across all observed months split by Area column
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  exportChartContainerToPng(
                    areaChartRef.current,
                    `${safeSlug}_rural_urban.png`,
                    'Rural vs Urban Unemployment Rate Comparison (%)',
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 whitespace-nowrap hover:bg-slate-50"
              >
                <ImageDown className="h-3.5 w-3.5" />
                Save PNG
              </button>
            </div>
            <div ref={areaChartRef} className="h-[260px] w-full px-4 py-4">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analysis.areaSummary} margin={{ top: 12, right: 16, left: 0, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="area" tick={{ fontSize: 12, fill: '#475569' }} />
                  <YAxis tickFormatter={(v) => `${v}%`} tick={{ fontSize: 12, fill: '#475569' }} width={48} />
                  <Tooltip
                    formatter={(v: unknown) => [typeof v === 'number' ? `${v.toFixed(2)}%` : '—', 'Rate']}
                    contentStyle={{ borderRadius: '8px', borderColor: '#CBD5E1', fontSize: '12px' }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="preMeanRate" name="Pre-lockdown Mean (%)" fill="#0F766E" radius={[4, 4, 0, 0]} maxBarSize={48} />
                  <Bar dataKey="postMeanRate" name="Post-lockdown Mean (%)" fill="#BE123C" radius={[4, 4, 0, 0]} maxBarSize={48} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="grid grid-cols-2 divide-x divide-slate-200 border-t border-slate-200 text-xs">
              {analysis.areaSummary.slice(0, 2).map((a) => (
                <div key={a.area} className="px-5 py-3.5">
                  <div className="font-medium text-slate-800">{a.area} (n={a.recordCount})</div>
                  <div className="mt-1 font-mono text-slate-800 tabular-nums">
                    Overall {a.meanRate.toFixed(2)}% · Median {a.medianRate.toFixed(2)}%
                  </div>
                  <div className="mt-0.5 text-slate-500 tabular-nums">
                    Peak {a.peakRate.toFixed(2)}% ({a.peakRegion ?? '—'})
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>

      {/* 3. State Breakdown */}
      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Breakdown by state / region</h3>
            <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
              {filteredStates.length} of {analysis.stateBreakdown.length} regions shown · Chart displays top 15 by current selection
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {analysis.hasAreaColumn && (
              <div className="flex rounded-lg bg-slate-100 p-0.5">
                {(['all', 'rural', 'urban'] as const).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setAreaFilter(opt)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize whitespace-nowrap transition-colors ${
                      areaFilter === opt ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            )}
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={stateSearch}
                onChange={(e) => setStateSearch(e.target.value)}
                placeholder="Filter state…"
                className="w-44 rounded-lg border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 outline-none focus:border-blue-700"
              />
            </div>
            <button
              type="button"
              onClick={() =>
                exportChartContainerToPng(
                  stateChartRef.current,
                  `${safeSlug}_state_breakdown.png`,
                  `Mean Unemployment Rate by State (${areaFilter.toUpperCase()})`,
                )
              }
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 whitespace-nowrap hover:bg-slate-50"
            >
              <ImageDown className="h-3.5 w-3.5" />
              Save PNG
            </button>
          </div>
        </div>

        <div ref={stateChartRef} className="h-[360px] w-full border-b border-slate-200 px-4 py-4">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={topStatesBarData}
              layout="vertical"
              margin={{ top: 4, right: 24, left: 10, bottom: 4 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
              <XAxis type="number" tickFormatter={(v) => `${v}%`} tick={{ fontSize: 12, fill: '#475569' }} />
              <YAxis
                type="category"
                dataKey="region"
                width={136}
                tick={{ fontSize: 11, fill: '#334155' }}
              />
              <Tooltip
                formatter={(val: unknown) => [typeof val === 'number' ? `${val.toFixed(2)}%` : '—', 'Mean rate']}
                labelFormatter={(_lbl, payload) => payload?.[0]?.payload?.fullRegion ?? ''}
                contentStyle={{ borderRadius: '8px', borderColor: '#CBD5E1', fontSize: '12px' }}
              />
              <Bar dataKey="rate" name="Mean Unemployment (%)" fill="#1D4ED8" radius={[0, 4, 4, 0]} maxBarSize={18} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-600">
                <th className="px-5 py-3">
                  <button type="button" onClick={() => toggleSort('region')} className="inline-flex items-center gap-1 hover:text-slate-900">
                    State / Region <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-4 py-3 text-right">
                  <button type="button" onClick={() => toggleSort('meanRate')} className="inline-flex items-center gap-1 hover:text-slate-900">
                    Mean (%) <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-4 py-3 text-right">
                  <button type="button" onClick={() => toggleSort('preMeanRate')} className="inline-flex items-center gap-1 hover:text-slate-900">
                    Pre (%) <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-4 py-3 text-right">
                  <button type="button" onClick={() => toggleSort('postMeanRate')} className="inline-flex items-center gap-1 hover:text-slate-900">
                    Post (%) <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-4 py-3 text-right">
                  <button type="button" onClick={() => toggleSort('deltaPoints')} className="inline-flex items-center gap-1 hover:text-slate-900">
                    Delta (pp) <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-4 py-3 text-right">
                  <button type="button" onClick={() => toggleSort('maxRate')} className="inline-flex items-center gap-1 hover:text-slate-900">
                    Peak (%) <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                {analysis.hasAreaColumn && (
                  <>
                    <th className="px-4 py-3 text-right">Rural (%)</th>
                    <th className="px-4 py-3 text-right">Urban (%)</th>
                  </>
                )}
                <th className="px-5 py-3 text-right">Obs.</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredStates.map((row) => (
                <tr key={row.region} className="hover:bg-slate-50/70">
                  <td className="px-5 py-2.5 font-medium text-slate-900">{row.region}</td>
                  <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-900 tabular-nums">
                    {row.meanRate.toFixed(2)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-600 tabular-nums">
                    {row.preMeanRate !== null ? row.preMeanRate.toFixed(2) : '—'}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-600 tabular-nums">
                    {row.postMeanRate !== null ? row.postMeanRate.toFixed(2) : '—'}
                  </td>
                  <td
                    className={`px-4 py-2.5 text-right font-mono text-xs font-medium tabular-nums ${
                      row.deltaPoints === null
                        ? 'text-slate-400'
                        : row.deltaPoints >= 0
                        ? 'text-rose-700'
                        : 'text-teal-700'
                    }`}
                  >
                    {row.deltaPoints !== null
                      ? `${row.deltaPoints >= 0 ? '+' : ''}${row.deltaPoints.toFixed(2)}`
                      : '—'}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-700 tabular-nums">
                    {row.maxRate.toFixed(2)}
                  </td>
                  {analysis.hasAreaColumn && (
                    <>
                      <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-600 tabular-nums">
                        {row.ruralMeanRate !== null ? row.ruralMeanRate.toFixed(2) : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-600 tabular-nums">
                        {row.urbanMeanRate !== null ? row.urbanMeanRate.toFixed(2) : '—'}
                      </td>
                    </>
                  )}
                  <td className="px-5 py-2.5 text-right font-mono text-xs text-slate-500 tabular-nums">
                    {row.recordCount}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 4. Seasonality Assessment */}
      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Seasonality check (≥ 2 full years required)</h3>
            <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
              Observed span: {analysis.dateRange.calendarDays} days · {analysis.dateRange.distinctMonths} distinct months
            </p>
          </div>
          {analysis.seasonality.eligible && (
            <button
              type="button"
              onClick={() =>
                exportChartContainerToPng(
                  seasonChartRef.current,
                  `${safeSlug}_seasonality.png`,
                  'Exploratory Monthly Seasonal Averages (%)',
                )
              }
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 whitespace-nowrap hover:bg-slate-50"
            >
              <ImageDown className="h-3.5 w-3.5" />
              Save PNG
            </button>
          )}
        </div>
        <div className="px-6 py-5">
          {!analysis.seasonality.eligible ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50/60 px-4 py-4 text-sm text-amber-950">
              <div className="font-semibold">Seasonality cannot be determined</div>
              <p className="mt-1 text-amber-900/90">{analysis.seasonality.reason}</p>
            </div>
          ) : (
            <>
              <p className="mb-4 text-sm text-slate-600">{analysis.seasonality.reason}</p>
              <div ref={seasonChartRef} className="h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analysis.seasonality.points} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="monthLabel" tick={{ fontSize: 12, fill: '#475569' }} />
                    <YAxis tickFormatter={(v) => `${v}%`} tick={{ fontSize: 12, fill: '#475569' }} width={48} />
                    <Tooltip
                      formatter={(v: unknown) => [typeof v === 'number' ? `${v.toFixed(2)}%` : '—', 'Avg Rate']}
                      contentStyle={{ borderRadius: '8px', borderColor: '#CBD5E1', fontSize: '12px' }}
                    />
                    <Bar dataKey="averageRate" name="Average Rate (%)" fill="#334155" radius={[4, 4, 0, 0]} maxBarSize={40} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </>
          )}
        </div>
      </section>

      {/* 5. Transparent Cleaning Audit Log */}
      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-6 py-4">
          <h3 className="text-base font-semibold text-slate-900">Data cleaning log</h3>
          <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
            {analysis.rowsBeforeCleaning.toLocaleString()} raw rows → {analysis.rowsAfterCleaning.toLocaleString()} cleaned rows retained
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-600">
                <th className="w-16 px-5 py-3">Step</th>
                <th className="px-4 py-3">Operation</th>
                <th className="px-4 py-3">Explanation</th>
                <th className="px-5 py-3 text-right">Affected</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {analysis.cleaningLog.map((item) => (
                <tr key={item.step}>
                  <td className="px-5 py-3 font-mono text-xs text-slate-500 tabular-nums">0{item.step}</td>
                  <td className="px-4 py-3 font-medium text-slate-900 whitespace-nowrap">{item.title}</td>
                  <td className="px-4 py-3 text-xs text-slate-600">{item.detail}</td>
                  <td className="px-5 py-3 text-right font-mono text-xs font-medium text-slate-900 tabular-nums">
                    {item.affectedCount.toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
