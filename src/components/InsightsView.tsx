import React from 'react';
import { ArrowRight } from 'lucide-react';
import type { DatasetSummary } from '../types/analysis.ts';

interface InsightsViewProps {
  dataset: DatasetSummary;
  onOpenAnalysis: () => void;
}

export function InsightsView({ dataset, onOpenAnalysis }: InsightsViewProps) {
  const analysis = dataset.analysis;
  if (!analysis) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center">
        <h2 className="text-lg font-semibold text-slate-900">Analysis has not been approved yet</h2>
        <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
          Policy insights are generated strictly from verified run outputs after you inspect the raw CSV files and give the OK to run cleaning and analysis.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white px-6 py-5 sm:flex-row sm:items-end">
        <div>
          <div className="text-xs text-slate-500 tabular-nums">
            {analysis.sourceFileNames.join(', ')} · {analysis.dateRange.minDate} to {analysis.dateRange.maxDate} · n={analysis.rowsAfterCleaning.toLocaleString()} cleaned records
          </div>
          <h2 className="mt-1 text-xl font-semibold text-slate-900">Policy-relevant insights</h2>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">
            Every finding below is computed directly from the cleaned dataset and explicitly states its scope without claiming causation beyond what the records show.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenAnalysis}
          className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50"
        >
          Open charts
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>

      <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
        {analysis.insights.map((insight) => (
          <article key={insight.id} className="grid gap-4 px-6 py-6 md:grid-cols-[1fr_280px] md:gap-8">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                0{insight.id}. {insight.title}
              </h3>
              <p className="mt-2 max-w-[68ch] text-sm leading-relaxed text-slate-700">{insight.finding}</p>
              <p className="mt-2.5 text-xs text-slate-500">
                <span className="font-medium text-slate-700">Boundary & caveat:</span> {insight.caveat}
              </p>
            </div>
            <div className="flex flex-col justify-center rounded-lg border border-slate-200 bg-slate-50/70 px-4 py-3.5">
              <div className="text-xs text-slate-500">Cited metric</div>
              <div className="mt-1 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                {insight.metricCite}
              </div>
              <div className="mt-2 text-xs text-slate-500">Source: {insight.chartRef}</div>
            </div>
          </article>
        ))}
      </div>

      <div className="rounded-xl border border-slate-200 bg-slate-50 px-6 py-4 text-xs leading-relaxed text-slate-600">
        <span className="font-semibold text-slate-800">Averaging caveat:</span>{' '}
        {analysis.averagingMethodologyNote}
      </div>
    </div>
  );
}
