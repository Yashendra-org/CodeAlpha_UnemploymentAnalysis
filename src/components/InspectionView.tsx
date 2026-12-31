import React from 'react';
import { AlertTriangle, ArrowRight, CheckCircle2 } from 'lucide-react';
import type { AuthUser, DatasetSummary, FileInspectionReport } from '../types/analysis.ts';

interface InspectionViewProps {
  dataset: DatasetSummary;
  currentUser: AuthUser | null;
  approving: boolean;
  approveError: string | null;
  onApprove: () => void;
  onOpenAnalysis: () => void;
  onRequireAuth: () => void;
}

function visualizeSpaces(str: string): string {
  // Replace leading and trailing spaces with visible middle dot indicator for audit clarity
  const leadMatch = str.match(/^(\s+)/);
  const trailMatch = str.match(/(\s+)$/);
  let out = str.trim();
  if (!out && str.length > 0) return '·'.repeat(str.length);
  if (leadMatch) out = '·'.repeat(leadMatch[1].length) + out;
  if (trailMatch) out = out + '·'.repeat(trailMatch[1].length);
  return out;
}

function FileInspectionCard({ report }: { report: FileInspectionReport }) {
  const hasWarnings =
    report.strayWhitespaceHeaderCount > 0 ||
    report.strayWhitespaceCellCount > 0 ||
    report.duplicateRowsRaw > 0 ||
    report.duplicateRowsAfterTrim > 0 ||
    report.completelyBlankRows > 0 ||
    report.columns.some((c) => c.missingCount > 0);

  return (
    <section className="rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-slate-200 px-6 py-5">
        <div>
          <h3 className="font-mono text-base font-semibold text-slate-900">{report.fileName}</h3>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 tabular-nums">
            <span>{report.rowCount.toLocaleString()} rows</span>
            <span aria-hidden="true">·</span>
            <span>{report.columnCount} columns</span>
            <span aria-hidden="true">·</span>
            <span>{(report.sizeBytes / 1024).toFixed(1)} KB</span>
            {report.dateRange.minDate && report.dateRange.maxDate && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  {report.dateRange.minDate} to {report.dateRange.maxDate}
                </span>
              </>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
          {hasWarnings ? (
            <>
              <AlertTriangle className="h-3.5 w-3.5 text-amber-700" />
              <span className="text-amber-800">Cleaning items detected</span>
            </>
          ) : (
            <>
              <CheckCircle2 className="h-3.5 w-3.5 text-teal-700" />
              <span className="text-teal-800">No formatting anomalies</span>
            </>
          )}
        </div>
      </div>

      {/* Summary metrics strip */}
      <div className="grid grid-cols-2 divide-y divide-slate-200 border-b border-slate-200 sm:grid-cols-3 lg:grid-cols-6 lg:divide-x lg:divide-y-0">
        <div className="px-5 py-4">
          <div className="text-xs text-slate-500">Date span</div>
          <div className="mt-1 font-mono text-sm font-semibold text-slate-900 tabular-nums">
            {report.dateRange.minDate && report.dateRange.maxDate
              ? `${report.dateRange.distinctMonths} mo`
              : 'Not found'}
          </div>
          <div className="mt-0.5 text-xs text-slate-500 tabular-nums">
            {report.dateRange.calendarDays} days
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs text-slate-500">Seasonality check</div>
          <div className="mt-1 text-sm font-semibold text-slate-900">
            {report.dateRange.spansTwoFullYears ? 'Eligible' : 'Too short'}
          </div>
          <div className="mt-0.5 text-xs text-slate-500">
            {report.dateRange.spansTwoFullYears ? '≥ 2 full years' : '< 2 full years'}
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs text-slate-500">Header stray spaces</div>
          <div
            className={`mt-1 font-mono text-sm font-semibold tabular-nums ${
              report.strayWhitespaceHeaderCount > 0 ? 'text-amber-800' : 'text-slate-900'
            }`}
          >
            {report.strayWhitespaceHeaderCount}
          </div>
          <div className="mt-0.5 text-xs text-slate-500">columns affected</div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs text-slate-500">Cell stray spaces</div>
          <div
            className={`mt-1 font-mono text-sm font-semibold tabular-nums ${
              report.strayWhitespaceCellCount > 0 ? 'text-amber-800' : 'text-slate-900'
            }`}
          >
            {report.strayWhitespaceCellCount.toLocaleString()}
          </div>
          <div className="mt-0.5 text-xs text-slate-500">cells with edge spaces</div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs text-slate-500">Duplicate rows</div>
          <div
            className={`mt-1 font-mono text-sm font-semibold tabular-nums ${
              report.duplicateRowsAfterTrim > 0 ? 'text-amber-800' : 'text-slate-900'
            }`}
          >
            {report.duplicateRowsRaw} raw / {report.duplicateRowsAfterTrim} trim
          </div>
          <div className="mt-0.5 text-xs text-slate-500">exact repeats</div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs text-slate-500">Blank rows</div>
          <div
            className={`mt-1 font-mono text-sm font-semibold tabular-nums ${
              report.completelyBlankRows > 0 ? 'text-amber-800' : 'text-slate-900'
            }`}
          >
            {report.completelyBlankRows}
          </div>
          <div className="mt-0.5 text-xs text-slate-500">all-empty lines</div>
        </div>
      </div>

      {/* Column audit table */}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-600">
              <th className="px-5 py-3">Column name (raw → trimmed)</th>
              <th className="px-4 py-3">Inferred type</th>
              <th className="px-4 py-3 text-right">Non-null</th>
              <th className="px-4 py-3 text-right">Missing</th>
              <th className="px-4 py-3 text-right">Distinct</th>
              <th className="px-5 py-3">Stray value spaces</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {report.columns.map((col, idx) => (
              <tr key={`${col.rawName}-${idx}`} className="hover:bg-slate-50/60">
                <td className="px-5 py-3 font-mono text-xs text-slate-900">
                  {col.hasStrayWhitespace ? (
                    <div className="space-y-0.5">
                      <span className="text-amber-800">&quot;{visualizeSpaces(col.rawName)}&quot;</span>
                      <span className="ml-2 text-slate-500">→ {col.trimmedName}</span>
                    </div>
                  ) : (
                    <span>{col.rawName}</span>
                  )}
                </td>
                <td className="px-4 py-3 font-mono text-xs text-slate-700">{col.inferredType}</td>
                <td className="px-4 py-3 text-right font-mono text-xs text-slate-700 tabular-nums">
                  {col.nonNullCount.toLocaleString()}
                </td>
                <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                  <span className={col.missingCount > 0 ? 'font-medium text-amber-800' : 'text-slate-600'}>
                    {col.missingCount.toLocaleString()} ({col.missingPercent.toFixed(1)}%)
                  </span>
                </td>
                <td className="px-4 py-3 text-right font-mono text-xs text-slate-700 tabular-nums">
                  {col.distinctCount.toLocaleString()}
                </td>
                <td className="px-5 py-3 text-xs">
                  {col.straySpaceValueCount > 0 ? (
                    <div className="space-y-0.5">
                      <span className="font-mono font-medium text-amber-800 tabular-nums">
                        {col.straySpaceValueCount.toLocaleString()} cells
                      </span>
                      <div className="font-mono text-[11px] text-slate-500 truncate max-w-[260px]">
                        e.g. {col.straySpaceExamples.map((ex) => `"${visualizeSpaces(ex)}"`).join(', ')}
                      </div>
                    </div>
                  ) : (
                    <span className="text-slate-400">None</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Detected schema mapping line */}
      <div className="border-t border-slate-200 bg-slate-50/50 px-6 py-3.5 text-xs text-slate-600">
        <span className="font-medium text-slate-800">Detected fields:</span>{' '}
        Date = <span className="font-mono text-slate-900">{report.detectedColumns.dateColumn ?? 'not found'}</span>
        {' · '}Region = <span className="font-mono text-slate-900">{report.detectedColumns.regionColumn ?? 'not found'}</span>
        {' · '}Unemployment Rate ={' '}
        <span className="font-mono text-slate-900">{report.detectedColumns.unemploymentRateColumn ?? 'not found'}</span>
        {' · '}Area (Rural/Urban) ={' '}
        <span className="font-mono text-slate-900">{report.detectedColumns.areaColumn ?? 'absent'}</span>
        {' · '}Employed ={' '}
        <span className="font-mono text-slate-900">{report.detectedColumns.employedColumn ?? 'absent'}</span>
      </div>

      {/* Raw sample preview */}
      {report.previewRows.length > 0 && (
        <div className="border-t border-slate-200 px-6 py-4">
          <div className="mb-2.5 text-xs font-medium text-slate-700">
            Raw sample preview (first {report.previewRows.length} rows · middle dot &quot;·&quot; marks leading/trailing whitespace)
          </div>
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full min-w-[700px] border-collapse text-left font-mono text-[11px]">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  {report.columns.map((c, idx) => (
                    <th key={`${c.rawName}-h-${idx}`} className="whitespace-nowrap px-3 py-2 font-medium">
                      {c.hasStrayWhitespace ? (
                        <span className="text-amber-800">{visualizeSpaces(c.rawName)}</span>
                      ) : (
                        c.rawName
                      )}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {report.previewRows.map((row, rIdx) => (
                  <tr key={rIdx} className="hover:bg-slate-50/70">
                    {report.columns.map((c, cIdx) => {
                      const val = row[c.rawName] ?? '';
                      const edgeSpace = val.length > 0 && val !== val.trim();
                      return (
                        <td
                          key={`${rIdx}-${cIdx}`}
                          className={`whitespace-nowrap px-3 py-1.5 ${
                            edgeSpace ? 'bg-amber-50/70 text-amber-900' : 'text-slate-700'
                          }`}
                        >
                          {val === '' ? <span className="text-slate-300">(empty)</span> : visualizeSpaces(val)}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}

export function InspectionView({
  dataset,
  currentUser,
  approving,
  approveError,
  onApprove,
  onOpenAnalysis,
  onRequireAuth,
}: InspectionViewProps) {
  const isOwner = currentUser !== null && currentUser.id === dataset.ownerId;
  const isAnalyzed = dataset.status === 'analyzed';

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white px-6 py-5 sm:flex-row sm:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>{dataset.fileCount} file{dataset.fileCount === 1 ? '' : 's'}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{dataset.totalRowsRaw.toLocaleString()} raw rows</span>
            <span aria-hidden="true">·</span>
            <span>Uploaded by {dataset.ownerName}</span>
            <span aria-hidden="true">·</span>
            <span className={isAnalyzed ? 'font-medium text-teal-800' : 'font-medium text-amber-800'}>
              {isAnalyzed ? 'Approved & analyzed' : 'Awaiting your OK before analysis'}
            </span>
          </div>
          <h2 className="mt-1 text-xl font-semibold text-slate-900">{dataset.name}</h2>
        </div>

        <div className="flex shrink-0 items-center gap-3">
          {isAnalyzed ? (
            <button
              type="button"
              onClick={onOpenAnalysis}
              className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-800"
            >
              View analysis
              <ArrowRight className="h-4 w-4" />
            </button>
          ) : !currentUser ? (
            <button
              type="button"
              onClick={onRequireAuth}
              className="whitespace-nowrap rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-800"
            >
              Sign in to approve
            </button>
          ) : isOwner ? (
            <button
              type="button"
              disabled={approving}
              onClick={onApprove}
              className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-800 disabled:opacity-60"
            >
              {approving ? 'Cleaning & analyzing…' : 'OK — Clean & run analysis'}
              <ArrowRight className="h-4 w-4" />
            </button>
          ) : (
            <span className="text-xs text-slate-500">Only {dataset.ownerName} can approve this upload</span>
          )}
        </div>
      </div>

      {approveError && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {approveError}
        </div>
      )}

      {!isAnalyzed && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-6 py-4 text-sm text-slate-700">
          <span className="font-semibold text-slate-900">Planned cleaning steps once you click OK:</span>{' '}
          (1) Trim stray whitespace from column names, (2) trim leading/trailing spaces in string cells, (3) drop all-blank rows, (4) standardize dates to ISO <span className="font-mono text-xs">YYYY-MM-DD</span> and coerce numeric rates (0–100%), (5) normalize Rural/Urban casing when present, and (6) remove duplicate records sharing date, state/region, area, and unemployment rate.
        </div>
      )}

      <div className="space-y-6">
        {dataset.inspections.map((report) => (
          <FileInspectionCard key={report.id} report={report} />
        ))}
      </div>
    </div>
  );
}
