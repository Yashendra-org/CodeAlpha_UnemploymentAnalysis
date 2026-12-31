export interface AuthUser {
  id: string;
  name: string;
  email: string;
  createdAt: string;
}

export interface ColumnInspection {
  rawName: string;
  trimmedName: string;
  hasStrayWhitespace: boolean;
  inferredType: 'date' | 'number' | 'string' | 'empty';
  nonNullCount: number;
  missingCount: number;
  missingPercent: number;
  distinctCount: number;
  straySpaceValueCount: number;
  straySpaceExamples: string[];
  sampleValues: string[];
}

export interface DetectedColumns {
  dateColumn: string | null;
  regionColumn: string | null;
  areaColumn: string | null;
  unemploymentRateColumn: string | null;
  employedColumn: string | null;
  labourParticipationColumn: string | null;
  frequencyColumn: string | null;
}

export interface FileInspectionReport {
  id: string;
  fileName: string;
  sizeBytes: number;
  rowCount: number;
  columnCount: number;
  columns: ColumnInspection[];
  duplicateRowsRaw: number;
  duplicateRowsAfterTrim: number;
  completelyBlankRows: number;
  strayWhitespaceHeaderCount: number;
  strayWhitespaceCellCount: number;
  dateRange: {
    column: string | null;
    minDate: string | null;
    maxDate: string | null;
    calendarDays: number;
    distinctMonths: number;
    unparseableDateCount: number;
    spansTwoFullYears: boolean;
  };
  detectedColumns: DetectedColumns;
  previewRows: Array<Record<string, string>>;
}

export interface CleaningStepLog {
  step: number;
  title: string;
  detail: string;
  affectedCount: number;
}

export interface MonthlyTrendPoint {
  monthKey: string; // YYYY-MM
  label: string; // e.g., Jan 2020
  simpleMeanRate: number;
  weightedMeanRate: number | null;
  ruralMeanRate: number | null;
  urbanMeanRate: number | null;
  medianRate: number;
  minRate: number;
  maxRate: number;
  stateCount: number;
  recordCount: number;
  totalEmployed: number | null;
  period: 'pre' | 'post' | 'mixed';
}

export interface PeriodStats {
  label: string;
  recordCount: number;
  distinctMonths: number;
  meanRate: number | null;
  weightedMeanRate: number | null;
  medianRate: number | null;
  minRate: number | null;
  maxRate: number | null;
  peakDate: string | null;
  peakRegion: string | null;
}

export interface StateBreakdownRow {
  region: string;
  recordCount: number;
  meanRate: number;
  minRate: number;
  maxRate: number;
  preMeanRate: number | null;
  postMeanRate: number | null;
  deltaPoints: number | null;
  ruralMeanRate: number | null;
  urbanMeanRate: number | null;
  avgEmployed: number | null;
  avgLpr: number | null;
}

export interface AreaSummary {
  area: string;
  recordCount: number;
  meanRate: number;
  medianRate: number;
  preMeanRate: number | null;
  postMeanRate: number | null;
  deltaPoints: number | null;
  peakRate: number;
  peakDate: string | null;
  peakRegion: string | null;
}

export interface SeasonalityPoint {
  monthNumber: number;
  monthLabel: string;
  averageRate: number;
  yearsObserved: number;
}

export interface PolicyInsight {
  id: number;
  title: string;
  finding: string;
  metricCite: string;
  chartRef: string;
  caveat: string;
}

export interface CleanedDataRow {
  date: string;
  monthKey: string;
  region: string;
  area: string | null;
  rate: number;
  employed: number | null;
  lpr: number | null;
  frequency: string | null;
  period: 'pre' | 'post';
  sourceFile: string;
}

export interface AnalysisResult {
  analyzedAt: string;
  lockdownCutoff: string;
  sourceFileNames: string[];
  cleaningLog: CleaningStepLog[];
  rowsBeforeCleaning: number;
  rowsAfterCleaning: number;
  averagingMethodologyNote: string;
  nationalMeanSimple: number;
  nationalMeanWeighted: number | null;
  nationalMedian: number;
  nationalMin: { value: number; date: string; region: string };
  nationalMax: { value: number; date: string; region: string };
  dateRange: {
    minDate: string;
    maxDate: string;
    calendarDays: number;
    distinctMonths: number;
    spansTwoFullYears: boolean;
  };
  monthlyTrend: MonthlyTrendPoint[];
  preLockdown: PeriodStats;
  postLockdown: PeriodStats;
  deltaMeanPoints: number | null;
  hasAreaColumn: boolean;
  areaSummary: AreaSummary[];
  stateBreakdown: StateBreakdownRow[];
  seasonality: {
    eligible: boolean;
    reason: string;
    points: SeasonalityPoint[];
  };
  insights: PolicyInsight[];
  cleanedPreview: CleanedDataRow[];
}

export interface DatasetSummary {
  id: string;
  name: string;
  ownerId: string;
  ownerName: string;
  uploadedAt: string;
  approvedAt: string | null;
  status: 'awaiting_approval' | 'analyzed';
  fileCount: number;
  totalRowsRaw: number;
  fileNames: string[];
  inspections: FileInspectionReport[];
  analysis: AnalysisResult | null;
}

export interface RepoFileEntry {
  path: string;
  category: 'Root & DevOps' | 'Python Analysis' | 'Django Backend' | 'ML Pipeline' | 'Docs & Tests';
  sizeBytes: number;
}
