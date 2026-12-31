import crypto from 'crypto';
import Papa from 'papaparse';
import type {
  AnalysisResult,
  AreaSummary,
  CleanedDataRow,
  CleaningStepLog,
  ColumnInspection,
  DetectedColumns,
  FileInspectionReport,
  MonthlyTrendPoint,
  PeriodStats,
  PolicyInsight,
  SeasonalityPoint,
  StateBreakdownRow,
} from '../src/types/analysis.ts';

const LOCKDOWN_CUTOFF_ISO = '2020-03-25';
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_MAP: Record<string, number> = {
  jan: 0, january: 0,
  feb: 1, february: 1,
  mar: 2, march: 2,
  apr: 3, april: 3,
  may: 4,
  jun: 5, june: 5,
  jul: 6, july: 6,
  aug: 7, august: 7,
  sep: 8, sept: 8, september: 8,
  oct: 9, october: 9,
  nov: 10, november: 10,
  dec: 11, december: 11,
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function mean(vals: number[]): number {
  if (vals.length === 0) return 0;
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}

function median(vals: number[]): number {
  if (vals.length === 0) return 0;
  const sorted = [...vals].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return monthKey;
  return `${MONTH_SHORT[m - 1] ?? m} ${y}`;
}

export function parseFlexibleDate(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;

  // YYYYMMDD (compact format: "20200301")
  let m = s.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (m) {
    const year = Number(m[1]);
    const month = Number(m[2]);
    const day = Number(m[3]);
    if (isValidCalendarDate(year, month, day)) {
      return toIso(year, month, day);
    }
  }

  // YYYY-MM-DD or YYYY/MM/DD
  m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (m) {
    const year = Number(m[1]);
    const month = Number(m[2]);
    const day = Number(m[3]);
    if (isValidCalendarDate(year, month, day)) {
      return toIso(year, month, day);
    }
  }

  // DD-MM-YYYY or DD/MM/YYYY (standard India CMIE/Kaggle format: "31-05-2019")
  m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    const year = Number(m[3]);
    // Prefer DD-MM-YYYY when ambiguous, since Indian CSV datasets use DD-MM-YYYY
    if (a > 12 && isValidCalendarDate(year, b, a)) {
      return toIso(year, b, a);
    }
    if (b > 12 && isValidCalendarDate(year, a, b)) {
      return toIso(year, a, b);
    }
    if (isValidCalendarDate(year, b, a)) {
      return toIso(year, b, a);
    }
  }

  // DD Mon YYYY or DD-Mon-YY
  m = s.match(/^(\d{1,2})[-\s]+([A-Za-z]+)[-\s,]+(\d{2,4})$/);
  if (m) {
    const day = Number(m[1]);
    const monthIdx = MONTH_MAP[m[2].toLowerCase()];
    let year = Number(m[3]);
    if (year < 100) year += year >= 70 ? 1900 : 2000;
    if (monthIdx !== undefined && isValidCalendarDate(year, monthIdx + 1, day)) {
      return toIso(year, monthIdx + 1, day);
    }
  }

  // Mon YYYY
  m = s.match(/^([A-Za-z]+)[-\s]+(\d{4})$/);
  if (m) {
    const monthIdx = MONTH_MAP[m[1].toLowerCase()];
    const year = Number(m[2]);
    if (monthIdx !== undefined) {
      return toIso(year, monthIdx + 1, 1);
    }
  }

  // Fallback Date.parse only for ISO-like strings with year
  if (/\d{4}/.test(s)) {
    const ts = Date.parse(s);
    if (!Number.isNaN(ts)) {
      const d = new Date(ts);
      return toIso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
    }
  }

  return null;
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}

function toIso(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function parseNumeric(raw: string): number | null {
  const cleaned = raw.trim().replace(/,/g, '').replace(/%$/, '');
  if (!cleaned || cleaned.toLowerCase() === 'na' || cleaned.toLowerCase() === 'nan' || cleaned.toLowerCase() === 'null') {
    return null;
  }
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function isMissingValue(raw: string | undefined | null): boolean {
  if (raw === undefined || raw === null) return true;
  const t = raw.trim().toLowerCase();
  return t === '' || t === 'na' || t === 'n/a' || t === 'nan' || t === 'null' || t === 'none';
}

function hasEdgeWhitespace(val: string): boolean {
  return val.length > 0 && val !== val.trim();
}

function detectColumns(trimmedHeaders: string[]): DetectedColumns {
  const find = (patterns: RegExp[]): string | null => {
    for (const pat of patterns) {
      const match = trimmedHeaders.find((h) => pat.test(h.toLowerCase()));
      if (match) return match;
    }
    return null;
  };

  return {
    dateColumn: find([/^date$/, /date/, /month/, /period/]),
    regionColumn: find([/^region$/, /^state$/, /state/, /region/, /territory/]),
    areaColumn: find([/^area$/, /rural.*urban/, /urban.*rural/, /sector/, /zone.*type/, /location/]),
    unemploymentRateColumn: find([
      /estimated unemployment rate/,
      /unemployment rate/,
      /unemployment.*%/,
      /unemp/,
      /rate/,
    ]),
    employedColumn: find([/estimated employed/, /^employed$/, /employment count/, /employed/]),
    labourParticipationColumn: find([
      /labour participation/,
      /labor participation/,
      /lpr/,
      /participation rate/,
    ]),
    frequencyColumn: find([/^frequency$/, /frequency/, /freq/]),
  };
}

function inferColumnType(values: string[]): 'date' | 'number' | 'string' | 'empty' {
  const nonEmpty = values.filter((v) => !isMissingValue(v));
  if (nonEmpty.length === 0) return 'empty';
  const sample = nonEmpty.slice(0, 200);
  const numCount = sample.filter((v) => parseNumeric(v) !== null).length;
  if (numCount / sample.length >= 0.85) return 'number';
  const dateCount = sample.filter((v) => parseFlexibleDate(v) !== null).length;
  if (dateCount / sample.length >= 0.85) return 'date';
  return 'string';
}

export interface ParsedRawFile {
  fileName: string;
  sizeBytes: number;
  headers: string[];
  rows: Array<Record<string, string>>;
}

export function parseCsvRaw(fileName: string, csvText: string, sizeBytes: number): ParsedRawFile {
  // Strip UTF-8 BOM without touching column header whitespace
  const cleanText = csvText.replace(/^\uFEFF/, '');
  const result = Papa.parse<string[]>(cleanText, {
    header: false,
    skipEmptyLines: false,
  });

  const matrix = result.data.filter((r) => Array.isArray(r));
  if (matrix.length === 0) {
    return { fileName, sizeBytes, headers: [], rows: [] };
  }

  // Keep raw header names verbatim to detect stray spaces!
  const rawHeaders = matrix[0].map((h, i) => {
    const val = typeof h === 'string' ? h : '';
    return val.length === 0 ? `column_${i + 1}` : val;
  });

  const rows: Array<Record<string, string>> = [];
  for (let i = 1; i < matrix.length; i++) {
    const line = matrix[i];
    if (line.length === 1 && (line[0] ?? '') === '' && i === matrix.length - 1) {
      // ignore trailing newline artifact
      continue;
    }
    const obj: Record<string, string> = {};
    for (let c = 0; c < rawHeaders.length; c++) {
      obj[rawHeaders[c]] = typeof line[c] === 'string' ? line[c] : '';
    }
    rows.push(obj);
  }

  return { fileName, sizeBytes, headers: rawHeaders, rows };
}

export function inspectRawFile(parsed: ParsedRawFile): FileInspectionReport {
  const { fileName, sizeBytes, headers, rows } = parsed;
  const trimmedHeaders = headers.map((h) => h.trim());
  const detectedColumns = detectColumns(trimmedHeaders);

  const rawSeen = new Set<string>();
  let duplicateRowsRaw = 0;
  const trimSeen = new Set<string>();
  let duplicateRowsAfterTrim = 0;
  let completelyBlankRows = 0;

  for (const row of rows) {
    const vals = headers.map((h) => row[h] ?? '');
    const allBlank = vals.every((v) => isMissingValue(v));
    if (allBlank) {
      completelyBlankRows++;
      continue;
    }
    const rawKey = JSON.stringify(vals);
    if (rawSeen.has(rawKey)) duplicateRowsRaw++;
    else rawSeen.add(rawKey);

    const trimKey = JSON.stringify(vals.map((v) => v.trim()));
    if (trimSeen.has(trimKey)) duplicateRowsAfterTrim++;
    else trimSeen.add(trimKey);
  }

  let strayWhitespaceHeaderCount = 0;
  let strayWhitespaceCellCount = 0;

  const columns: ColumnInspection[] = headers.map((rawName) => {
    const trimmedName = rawName.trim();
    const hasStray = hasEdgeWhitespace(rawName);
    if (hasStray) strayWhitespaceHeaderCount++;

    const values = rows.map((r) => r[rawName] ?? '');
    const missingCount = values.filter((v) => isMissingValue(v)).length;
    const nonNullCount = values.length - missingCount;
    const distinctSet = new Set<string>();
    const strayExamplesSet = new Set<string>();
    let strayCount = 0;
    const samples: string[] = [];

    for (const v of values) {
      if (!isMissingValue(v)) {
        distinctSet.add(v.trim());
        if (samples.length < 4 && !samples.includes(v)) {
          samples.push(v);
        }
        if (hasEdgeWhitespace(v)) {
          strayCount++;
          strayWhitespaceCellCount++;
          if (strayExamplesSet.size < 3) {
            strayExamplesSet.add(v);
          }
        }
      }
    }

    return {
      rawName,
      trimmedName,
      hasStrayWhitespace: hasStray,
      inferredType: inferColumnType(values),
      nonNullCount,
      missingCount,
      missingPercent: values.length > 0 ? round2((missingCount / values.length) * 100) : 0,
      distinctCount: distinctSet.size,
      straySpaceValueCount: strayCount,
      straySpaceExamples: Array.from(strayExamplesSet),
      sampleValues: samples,
    };
  });

  // Compute date range from detected date column
  const dateRawHeader = detectedColumns.dateColumn
    ? headers.find((h) => h.trim() === detectedColumns.dateColumn) ?? null
    : null;

  let minDate: string | null = null;
  let maxDate: string | null = null;
  let unparseableDateCount = 0;
  const monthSet = new Set<string>();

  if (dateRawHeader) {
    for (const row of rows) {
      const val = row[dateRawHeader] ?? '';
      if (isMissingValue(val)) continue;
      const iso = parseFlexibleDate(val);
      if (!iso) {
        unparseableDateCount++;
        continue;
      }
      if (!minDate || iso < minDate) minDate = iso;
      if (!maxDate || iso > maxDate) maxDate = iso;
      monthSet.add(iso.slice(0, 7));
    }
  }

  let calendarDays = 0;
  if (minDate && maxDate) {
    const diffMs = Date.parse(maxDate) - Date.parse(minDate);
    calendarDays = Math.max(0, Math.round(diffMs / 86_400_000));
  }

  return {
    id: crypto.randomUUID(),
    fileName,
    sizeBytes,
    rowCount: rows.length,
    columnCount: headers.length,
    columns,
    duplicateRowsRaw,
    duplicateRowsAfterTrim,
    completelyBlankRows,
    strayWhitespaceHeaderCount,
    strayWhitespaceCellCount,
    dateRange: {
      column: detectedColumns.dateColumn,
      minDate,
      maxDate,
      calendarDays,
      distinctMonths: monthSet.size,
      unparseableDateCount,
      spansTwoFullYears: calendarDays >= 730 && monthSet.size >= 24,
    },
    detectedColumns,
    previewRows: rows.slice(0, 8),
  };
}

export function runFullAnalysis(rawFiles: ParsedRawFile[]): AnalysisResult {
  const cleaningLog: CleaningStepLog[] = [];
  let totalRawRows = 0;
  let headersTrimmed = 0;
  let cellSpacesTrimmed = 0;
  let blankRowsDropped = 0;
  let duplicatesDropped = 0;
  let invalidDateOrRateDropped = 0;
  let areaNormalized = 0;

  const cleanedRows: CleanedDataRow[] = [];
  const dedupKeys = new Set<string>();

  for (const file of rawFiles) {
    totalRawRows += file.rows.length;
    const rawToTrim = new Map<string, string>();
    const trimmedHeaders = file.headers.map((h) => {
      const t = h.trim();
      if (t !== h) headersTrimmed++;
      rawToTrim.set(h, t);
      return t;
    });

    const detected = detectColumns(trimmedHeaders);
    const colIndex = (name: string | null) =>
      name ? file.headers.find((h) => h.trim() === name) ?? null : null;

    const dateKey = colIndex(detected.dateColumn);
    const regionKey = colIndex(detected.regionColumn);
    const areaKey = colIndex(detected.areaColumn);
    const rateKey = colIndex(detected.unemploymentRateColumn);
    const empKey = colIndex(detected.employedColumn);
    const lprKey = colIndex(detected.labourParticipationColumn);
    const freqKey = colIndex(detected.frequencyColumn);

    if (!dateKey || !rateKey) {
      continue;
    }

    for (const rawRow of file.rows) {
      const values = file.headers.map((h) => rawRow[h] ?? '');
      if (values.every((v) => isMissingValue(v))) {
        blankRowsDropped++;
        continue;
      }

      // Count cell whitespace trimming
      for (const v of values) {
        if (hasEdgeWhitespace(v)) cellSpacesTrimmed++;
      }

      const dateIso = parseFlexibleDate(rawRow[dateKey] ?? '');
      const rateVal = parseNumeric(rawRow[rateKey] ?? '');
      const regionVal = regionKey ? (rawRow[regionKey] ?? '').trim() : 'Unspecified';

      if (!dateIso || rateVal === null || rateVal < 0 || rateVal > 100 || !regionVal) {
        invalidDateOrRateDropped++;
        continue;
      }

      let areaVal: string | null = null;
      if (areaKey) {
        const rawArea = (rawRow[areaKey] ?? '').trim();
        if (rawArea) {
          const lower = rawArea.toLowerCase();
          if (lower === 'rural') {
            if (rawArea !== 'Rural') areaNormalized++;
            areaVal = 'Rural';
          } else if (lower === 'urban') {
            if (rawArea !== 'Urban') areaNormalized++;
            areaVal = 'Urban';
          } else {
            areaVal = rawArea;
          }
        }
      }

      const employedVal = empKey ? parseNumeric(rawRow[empKey] ?? '') : null;
      const lprVal = lprKey ? parseNumeric(rawRow[lprKey] ?? '') : null;
      const freqVal = freqKey ? (rawRow[freqKey] ?? '').trim() || null : null;

      // Cross-file / intra-file duplicate guard on (date, region, area, rate)
      const dedupKey = `${dateIso}|${regionVal.toLowerCase()}|${(areaVal ?? '').toLowerCase()}|${rateVal.toFixed(4)}`;
      if (dedupKeys.has(dedupKey)) {
        duplicatesDropped++;
        continue;
      }
      dedupKeys.add(dedupKey);

      cleanedRows.push({
        date: dateIso,
        monthKey: dateIso.slice(0, 7),
        region: regionVal,
        area: areaVal,
        rate: round2(rateVal),
        employed: employedVal !== null ? Math.round(employedVal) : null,
        lpr: lprVal !== null ? round2(lprVal) : null,
        frequency: freqVal,
        period: dateIso < LOCKDOWN_CUTOFF_ISO ? 'pre' : 'post',
        sourceFile: file.fileName,
      });
    }
  }

  cleaningLog.push(
    {
      step: 1,
      title: 'Trim column headers',
      detail: 'Removed leading and trailing whitespace from column header names so lookups match consistently.',
      affectedCount: headersTrimmed,
    },
    {
      step: 2,
      title: 'Trim string cell values',
      detail: 'Stripped stray leading and trailing whitespace inside text, date, and numeric cell strings.',
      affectedCount: cellSpacesTrimmed,
    },
    {
      step: 3,
      title: 'Drop completely blank rows',
      detail: 'Removed rows where every column was empty, NA, or whitespace-only.',
      affectedCount: blankRowsDropped,
    },
    {
      step: 4,
      title: 'Standardize dates & coerce numerics',
      detail: 'Parsed Indian DD-MM-YYYY / ISO / named-month dates to ISO YYYY-MM-DD and dropped rows lacking valid date, region, or unemployment rate (0–100%).',
      affectedCount: invalidDateOrRateDropped,
    },
    {
      step: 5,
      title: 'Normalize Area labels',
      detail: 'Unified case variations of Rural and Urban categories where an Area column is present.',
      affectedCount: areaNormalized,
    },
    {
      step: 6,
      title: 'Remove duplicate records',
      detail: 'Deduplicated records sharing the exact same date, state/region, area, and unemployment rate.',
      affectedCount: duplicatesDropped,
    },
  );

  if (cleanedRows.length === 0) {
    throw new Error(
      'No valid rows remained after cleaning. Please verify your CSV contains a recognizable date column and unemployment rate column.',
    );
  }

  cleanedRows.sort((a, b) => a.date.localeCompare(b.date) || a.region.localeCompare(b.region));

  const allRates = cleanedRows.map((r) => r.rate);
  const nationalMeanSimple = round2(mean(allRates));
  const nationalMedian = round2(median(allRates));

  const hasEmployedWeights = cleanedRows.some((r) => r.employed !== null && r.employed > 0);
  const computeWeightedMean = (rows: CleanedDataRow[]): number | null => {
    const valid = rows.filter((r) => r.employed !== null && r.employed > 0 && r.rate < 100);
    if (valid.length === 0) return null;
    // Recover implied labour force = employed / (1 - u/100)
    let totalUnemployed = 0;
    let totalLf = 0;
    for (const r of valid) {
      const emp = r.employed as number;
      const u = r.rate / 100;
      const lf = emp / (1 - u);
      totalLf += lf;
      totalUnemployed += lf - emp;
    }
    return totalLf > 0 ? round2((totalUnemployed / totalLf) * 100) : null;
  };

  const nationalMeanWeighted = hasEmployedWeights ? computeWeightedMean(cleanedRows) : null;

  let minRow = cleanedRows[0];
  let maxRow = cleanedRows[0];
  for (const r of cleanedRows) {
    if (r.rate < minRow.rate) minRow = r;
    if (r.rate > maxRow.rate) maxRow = r;
  }

  const minDate = cleanedRows[0].date;
  const maxDate = cleanedRows[cleanedRows.length - 1].date;
  const calendarDays = Math.max(0, Math.round((Date.parse(maxDate) - Date.parse(minDate)) / 86_400_000));
  const hasAreaColumn = cleanedRows.some((r) => r.area !== null);

  // Monthly national trend
  const monthBuckets = new Map<string, CleanedDataRow[]>();
  for (const r of cleanedRows) {
    const arr = monthBuckets.get(r.monthKey) ?? [];
    arr.push(r);
    monthBuckets.set(r.monthKey, arr);
  }

  const monthlyTrend: MonthlyTrendPoint[] = Array.from(monthBuckets.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([monthKey, rows]) => {
      const rates = rows.map((r) => r.rate);
      const ruralRows = rows.filter((r) => r.area === 'Rural');
      const urbanRows = rows.filter((r) => r.area === 'Urban');
      const empRows = rows.filter((r) => r.employed !== null);
      const hasPre = rows.some((r) => r.period === 'pre');
      const hasPost = rows.some((r) => r.period === 'post');
      return {
        monthKey,
        label: formatMonthLabel(monthKey),
        simpleMeanRate: round2(mean(rates)),
        weightedMeanRate: hasEmployedWeights ? computeWeightedMean(rows) : null,
        ruralMeanRate: ruralRows.length > 0 ? round2(mean(ruralRows.map((r) => r.rate))) : null,
        urbanMeanRate: urbanRows.length > 0 ? round2(mean(urbanRows.map((r) => r.rate))) : null,
        medianRate: round2(median(rates)),
        minRate: round2(Math.min(...rates)),
        maxRate: round2(Math.max(...rates)),
        stateCount: new Set(rows.map((r) => r.region)).size,
        recordCount: rows.length,
        totalEmployed: empRows.length > 0 ? empRows.reduce((s, r) => s + (r.employed ?? 0), 0) : null,
        period: hasPre && hasPost ? 'mixed' : hasPost ? 'post' : 'pre',
      };
    });

  // Pre vs Post lockdown (cutoff: 2020-03-25)
  const buildPeriodStats = (label: string, rows: CleanedDataRow[]): PeriodStats => {
    if (rows.length === 0) {
      return {
        label,
        recordCount: 0,
        distinctMonths: 0,
        meanRate: null,
        weightedMeanRate: null,
        medianRate: null,
        minRate: null,
        maxRate: null,
        peakDate: null,
        peakRegion: null,
      };
    }
    const rates = rows.map((r) => r.rate);
    let peak = rows[0];
    for (const r of rows) {
      if (r.rate > peak.rate) peak = r;
    }
    return {
      label,
      recordCount: rows.length,
      distinctMonths: new Set(rows.map((r) => r.monthKey)).size,
      meanRate: round2(mean(rates)),
      weightedMeanRate: hasEmployedWeights ? computeWeightedMean(rows) : null,
      medianRate: round2(median(rates)),
      minRate: round2(Math.min(...rates)),
      maxRate: round2(Math.max(...rates)),
      peakDate: peak.date,
      peakRegion: peak.region,
    };
  };

  const preRows = cleanedRows.filter((r) => r.period === 'pre');
  const postRows = cleanedRows.filter((r) => r.period === 'post');
  const preLockdown = buildPeriodStats('Pre-lockdown (before 25 Mar 2020)', preRows);
  const postLockdown = buildPeriodStats('Post-lockdown (from 25 Mar 2020)', postRows);
  const deltaMeanPoints =
    preLockdown.meanRate !== null && postLockdown.meanRate !== null
      ? round2(postLockdown.meanRate - preLockdown.meanRate)
      : null;

  // State breakdown
  const stateBuckets = new Map<string, CleanedDataRow[]>();
  for (const r of cleanedRows) {
    const arr = stateBuckets.get(r.region) ?? [];
    arr.push(r);
    stateBuckets.set(r.region, arr);
  }

  const stateBreakdown: StateBreakdownRow[] = Array.from(stateBuckets.entries())
    .map(([region, rows]) => {
      const rates = rows.map((r) => r.rate);
      const sPre = rows.filter((r) => r.period === 'pre').map((r) => r.rate);
      const sPost = rows.filter((r) => r.period === 'post').map((r) => r.rate);
      const sRural = rows.filter((r) => r.area === 'Rural').map((r) => r.rate);
      const sUrban = rows.filter((r) => r.area === 'Urban').map((r) => r.rate);
      const sEmp = rows.filter((r) => r.employed !== null).map((r) => r.employed as number);
      const sLpr = rows.filter((r) => r.lpr !== null).map((r) => r.lpr as number);
      const preMean = sPre.length > 0 ? round2(mean(sPre)) : null;
      const postMean = sPost.length > 0 ? round2(mean(sPost)) : null;
      return {
        region,
        recordCount: rows.length,
        meanRate: round2(mean(rates)),
        minRate: round2(Math.min(...rates)),
        maxRate: round2(Math.max(...rates)),
        preMeanRate: preMean,
        postMeanRate: postMean,
        deltaPoints: preMean !== null && postMean !== null ? round2(postMean - preMean) : null,
        ruralMeanRate: sRural.length > 0 ? round2(mean(sRural)) : null,
        urbanMeanRate: sUrban.length > 0 ? round2(mean(sUrban)) : null,
        avgEmployed: sEmp.length > 0 ? Math.round(mean(sEmp)) : null,
        avgLpr: sLpr.length > 0 ? round2(mean(sLpr)) : null,
      };
    })
    .sort((a, b) => b.meanRate - a.meanRate);

  // Rural vs Urban summary
  const areaBuckets = new Map<string, CleanedDataRow[]>();
  for (const r of cleanedRows) {
    if (!r.area) continue;
    const arr = areaBuckets.get(r.area) ?? [];
    arr.push(r);
    areaBuckets.set(r.area, arr);
  }

  const areaSummary: AreaSummary[] = Array.from(areaBuckets.entries())
    .map(([area, rows]) => {
      const rates = rows.map((r) => r.rate);
      const aPre = rows.filter((r) => r.period === 'pre').map((r) => r.rate);
      const aPost = rows.filter((r) => r.period === 'post').map((r) => r.rate);
      const preMean = aPre.length > 0 ? round2(mean(aPre)) : null;
      const postMean = aPost.length > 0 ? round2(mean(aPost)) : null;
      let peak = rows[0];
      for (const r of rows) {
        if (r.rate > peak.rate) peak = r;
      }
      return {
        area,
        recordCount: rows.length,
        meanRate: round2(mean(rates)),
        medianRate: round2(median(rates)),
        preMeanRate: preMean,
        postMeanRate: postMean,
        deltaPoints: preMean !== null && postMean !== null ? round2(postMean - preMean) : null,
        peakRate: round2(peak.rate),
        peakDate: peak.date,
        peakRegion: peak.region,
      };
    })
    .sort((a, b) => a.area.localeCompare(b.area));

  // Seasonality check (strictly >= 2 full years = 730 days AND >= 24 distinct months)
  const spansTwoFullYears = calendarDays >= 730 && monthlyTrend.length >= 24;
  let seasonalityPoints: SeasonalityPoint[] = [];
  let seasonalityReason = '';

  if (!spansTwoFullYears) {
    seasonalityReason = `Seasonality cannot be determined because the cleaned dataset spans ${calendarDays} days (${monthlyTrend.length} distinct month${monthlyTrend.length === 1 ? '' : 's'}, from ${minDate} to ${maxDate}), which is less than the required two full years (730 days / 24 months).`;
  } else {
    seasonalityReason = `Dataset spans ${calendarDays} days (${monthlyTrend.length} distinct months), meeting the two-full-year threshold for exploratory monthly averaging.`;
    const byMonthNum = new Map<number, { rates: number[]; years: Set<string> }>();
    for (const r of cleanedRows) {
      const mNum = Number(r.monthKey.slice(5, 7));
      const entry = byMonthNum.get(mNum) ?? { rates: [], years: new Set<string>() };
      entry.rates.push(r.rate);
      entry.years.add(r.monthKey.slice(0, 4));
      byMonthNum.set(mNum, entry);
    }
    seasonalityPoints = Array.from(byMonthNum.entries())
      .sort(([a], [b]) => a - b)
      .map(([mNum, entry]) => ({
        monthNumber: mNum,
        monthLabel: MONTH_SHORT[mNum - 1] ?? String(mNum),
        averageRate: round2(mean(entry.rates)),
        yearsObserved: entry.years.size,
      }));
  }

  // Build 4-5 strictly data-bound, non-causal policy insights
  const insights: PolicyInsight[] = [];
  let insightIdx = 1;

  // 1. Pre vs Post lockdown shift (or overall average if single-period)
  if (deltaMeanPoints !== null && preLockdown.meanRate !== null && postLockdown.meanRate !== null) {
    const dir = deltaMeanPoints >= 0 ? 'higher' : 'lower';
    insights.push({
      id: insightIdx++,
      title: 'Step-change around the 25 March 2020 cutoff',
      finding: `Across all cleaned records, the simple state-level mean unemployment rate was ${Math.abs(deltaMeanPoints).toFixed(2)} percentage points ${dir} after 25 March 2020 (${postLockdown.meanRate.toFixed(2)}%, n=${postLockdown.recordCount}) compared with the pre-lockdown window (${preLockdown.meanRate.toFixed(2)}%, n=${preLockdown.recordCount}).`,
      metricCite: `${preLockdown.meanRate.toFixed(2)}% → ${postLockdown.meanRate.toFixed(2)}% (${deltaMeanPoints >= 0 ? '+' : ''}${deltaMeanPoints.toFixed(2)} pp)`,
      chartRef: 'Pre vs Post Lockdown Chart',
      caveat: 'Observational comparison around a calendar cutoff; it does not isolate lockdown policy from concurrent economic shocks.',
    });
  } else {
    insights.push({
      id: insightIdx++,
      title: 'Single-period coverage summary',
      finding: `All ${cleanedRows.length} cleaned observations fall within one side of the 25 March 2020 cutoff (${minDate} to ${maxDate}), with a simple mean rate of ${nationalMeanSimple.toFixed(2)}% and median of ${nationalMedian.toFixed(2)}%.`,
      metricCite: `Mean ${nationalMeanSimple.toFixed(2)}% · Median ${nationalMedian.toFixed(2)}%`,
      chartRef: 'National Trend Chart',
      caveat: 'A pre/post cutoff comparison requires records both before and on/after 25 March 2020.',
    });
  }

  // 2. Peak month and peak single state observation
  const peakMonth = monthlyTrend.reduce((best, p) => (p.simpleMeanRate > best.simpleMeanRate ? p : best), monthlyTrend[0]);
  insights.push({
    id: insightIdx++,
    title: 'Concentrated surge month and extreme reading',
    finding: `The highest monthly simple average across states occurred in ${peakMonth.label} at ${peakMonth.simpleMeanRate.toFixed(2)}% (${peakMonth.stateCount} states/regions observed). The single highest record was ${maxRow.rate.toFixed(2)}% in ${maxRow.region} on ${maxRow.date}.`,
    metricCite: `Peak month ${peakMonth.label}: ${peakMonth.simpleMeanRate.toFixed(2)}% · Single max: ${maxRow.rate.toFixed(2)}%`,
    chartRef: 'National Trend Chart',
    caveat: 'Rapid relief targeting requires state-level high-frequency monitoring because extreme readings can sit far above the national mean.',
  });

  // 3. Regional disparity across states
  const highestState = stateBreakdown[0];
  const lowestState = stateBreakdown[stateBreakdown.length - 1];
  if (highestState && lowestState && highestState.region !== lowestState.region) {
    const spread = round2(highestState.meanRate - lowestState.meanRate);
    insights.push({
      id: insightIdx++,
      title: 'Wide cross-state dispersion supports differentiated policy',
      finding: `Mean unemployment rates ranged from ${lowestState.meanRate.toFixed(2)}% in ${lowestState.region} (n=${lowestState.recordCount}) to ${highestState.meanRate.toFixed(2)}% in ${highestState.region} (n=${highestState.recordCount}), a spread of ${spread.toFixed(2)} percentage points.`,
      metricCite: `${highestState.region} ${highestState.meanRate.toFixed(2)}% vs ${lowestState.region} ${lowestState.meanRate.toFixed(2)}% (${spread.toFixed(2)} pp gap)`,
      chartRef: 'State Breakdown Chart',
      caveat: 'State averages reflect different observation counts and labour-force structures; uniform national averages mask local stress.',
    });
  }

  // 4. Rural vs Urban contrast (only if available) or Weighted vs Simple mean divergence
  const rural = areaSummary.find((a) => a.area === 'Rural');
  const urban = areaSummary.find((a) => a.area === 'Urban');
  if (rural && urban) {
    const gap = round2(urban.meanRate - rural.meanRate);
    const higherLabel = gap >= 0 ? 'Urban' : 'Rural';
    insights.push({
      id: insightIdx++,
      title: `${higherLabel} labour markets recorded higher average rates`,
      finding: `Over the observed period, Urban records averaged ${urban.meanRate.toFixed(2)}% (n=${urban.recordCount}) compared with ${rural.meanRate.toFixed(2)}% in Rural records (n=${rural.recordCount}), a difference of ${Math.abs(gap).toFixed(2)} percentage points.`,
      metricCite: `Urban ${urban.meanRate.toFixed(2)}% vs Rural ${rural.meanRate.toFixed(2)}% (${gap >= 0 ? '+' : ''}${gap.toFixed(2)} pp)`,
      chartRef: 'Rural vs Urban Chart',
      caveat: 'Aggregate Rural/Urban gaps combine differing state compositions and survey frequencies; this does not prove sector-level causation.',
    });
  } else if (nationalMeanWeighted !== null) {
    const diff = round2(nationalMeanSimple - nationalMeanWeighted);
    insights.push({
      id: insightIdx++,
      title: 'Unweighted mean differs from employment-weighted estimate',
      finding: `The simple unweighted average across state rows (${nationalMeanSimple.toFixed(2)}%) differs by ${Math.abs(diff).toFixed(2)} percentage points from the implied labour-force-weighted estimate (${nationalMeanWeighted.toFixed(2)}%).`,
      metricCite: `Simple ${nationalMeanSimple.toFixed(2)}% vs Weighted ${nationalMeanWeighted.toFixed(2)}%`,
      chartRef: 'National Trend Chart',
      caveat: 'Smaller states carry equal weight in a simple mean, which can shift headline policy readings.',
    });
  }

  // 5. Seasonality & measurement horizon caveat
  insights.push({
    id: insightIdx++,
    title: spansTwoFullYears
      ? 'Multi-year horizon permits exploratory seasonality review'
      : 'Insufficient horizon for seasonal adjustment claims',
    finding: spansTwoFullYears
      ? `Covering ${calendarDays} days across ${monthlyTrend.length} distinct months, the dataset supports comparing recurring calendar-month averages without extrapolating beyond observed years.`
      : `With only ${monthlyTrend.length} distinct months (${calendarDays} days, ${minDate} to ${maxDate}), recurring seasonal patterns cannot be separated from one-off shocks or trend shifts.`,
    metricCite: `${monthlyTrend.length} months · ${calendarDays} days`,
    chartRef: 'Seasonality Assessment Panel',
    caveat: spansTwoFullYears
      ? 'Calendar-month averages remain descriptive and can still be skewed by major shock years such as 2020.'
      : 'Policy planning should avoid attributing single-year monthly swings to recurring seasonal cycles until at least two full years are collected.',
  });

  const averagingMethodologyNote = hasEmployedWeights
    ? 'The primary trend plots the simple unweighted mean of state/region observations per month. A simple mean across states is NOT the official national unemployment rate because every state receives equal weight regardless of population or labour-force size. For comparison, this view also computes an implied labour-force-weighted rate reconstructed from Estimated Employed (LF = Employed / (1 - Rate/100)).'
    : 'The trend plots the simple unweighted mean of state/region observations per month. A simple mean across states is NOT the official national unemployment rate because every state receives equal weight regardless of labour-force size. No Estimated Employed column was detected to compute a weighted estimate.';

  return {
    analyzedAt: new Date().toISOString(),
    lockdownCutoff: LOCKDOWN_CUTOFF_ISO,
    sourceFileNames: rawFiles.map((f) => f.fileName),
    cleaningLog,
    rowsBeforeCleaning: totalRawRows,
    rowsAfterCleaning: cleanedRows.length,
    averagingMethodologyNote,
    nationalMeanSimple,
    nationalMeanWeighted,
    nationalMedian,
    nationalMin: { value: minRow.rate, date: minRow.date, region: minRow.region },
    nationalMax: { value: maxRow.rate, date: maxRow.date, region: maxRow.region },
    dateRange: {
      minDate,
      maxDate,
      calendarDays,
      distinctMonths: monthlyTrend.length,
      spansTwoFullYears,
    },
    monthlyTrend,
    preLockdown,
    postLockdown,
    deltaMeanPoints,
    hasAreaColumn,
    areaSummary,
    stateBreakdown,
    seasonality: {
      eligible: spansTwoFullYears,
      reason: seasonalityReason,
      points: seasonalityPoints,
    },
    insights: insights.slice(0, 5),
    cleanedPreview: cleanedRows.slice(0, 200),
  };
}

export function generateCleanedCsv(rawFiles: ParsedRawFile[]): string {
  const result = runFullAnalysis(rawFiles);
  const rows: string[][] = [
    ['date', 'month', 'region', 'area', 'unemployment_rate_pct', 'estimated_employed', 'labour_participation_rate_pct', 'frequency', 'period_vs_2020_03_25', 'source_file'],
  ];

  // Re-run full cleaned row list without the 200-row UI preview cap
  const dedupKeys = new Set<string>();
  const allRows: CleanedDataRow[] = [];
  for (const file of rawFiles) {
    const trimmedHeaders = file.headers.map((h) => h.trim());
    const detected = detectColumns(trimmedHeaders);
    const colKey = (name: string | null) =>
      name ? file.headers.find((h) => h.trim() === name) ?? null : null;
    const dateKey = colKey(detected.dateColumn);
    const regionKey = colKey(detected.regionColumn);
    const areaKey = colKey(detected.areaColumn);
    const rateKey = colKey(detected.unemploymentRateColumn);
    const empKey = colKey(detected.employedColumn);
    const lprKey = colKey(detected.labourParticipationColumn);
    const freqKey = colKey(detected.frequencyColumn);
    if (!dateKey || !rateKey) continue;

    for (const rawRow of file.rows) {
      const dateIso = parseFlexibleDate(rawRow[dateKey] ?? '');
      const rateVal = parseNumeric(rawRow[rateKey] ?? '');
      const regionVal = regionKey ? (rawRow[regionKey] ?? '').trim() : 'Unspecified';
      if (!dateIso || rateVal === null || rateVal < 0 || rateVal > 100 || !regionVal) continue;
      let areaVal: string | null = null;
      if (areaKey) {
        const rawArea = (rawRow[areaKey] ?? '').trim();
        if (rawArea) {
          areaVal = rawArea.toLowerCase() === 'rural' ? 'Rural' : rawArea.toLowerCase() === 'urban' ? 'Urban' : rawArea;
        }
      }
      const dedupKey = `${dateIso}|${regionVal.toLowerCase()}|${(areaVal ?? '').toLowerCase()}|${rateVal.toFixed(4)}`;
      if (dedupKeys.has(dedupKey)) continue;
      dedupKeys.add(dedupKey);
      allRows.push({
        date: dateIso,
        monthKey: dateIso.slice(0, 7),
        region: regionVal,
        area: areaVal,
        rate: round2(rateVal),
        employed: empKey ? (() => { const v = parseNumeric(rawRow[empKey] ?? ''); return v !== null ? Math.round(v) : null; })() : null,
        lpr: lprKey ? (() => { const v = parseNumeric(rawRow[lprKey] ?? ''); return v !== null ? round2(v) : null; })() : null,
        frequency: freqKey ? (rawRow[freqKey] ?? '').trim() || null : null,
        period: dateIso < LOCKDOWN_CUTOFF_ISO ? 'pre' : 'post',
        sourceFile: file.fileName,
      });
    }
  }
  allRows.sort((a, b) => a.date.localeCompare(b.date) || a.region.localeCompare(b.region));

  for (const r of allRows) {
    rows.push([
      r.date,
      r.monthKey,
      r.region,
      r.area ?? '',
      String(r.rate),
      r.employed !== null ? String(r.employed) : '',
      r.lpr !== null ? String(r.lpr) : '',
      r.frequency ?? '',
      r.period === 'pre' ? 'pre_lockdown' : 'post_lockdown',
      r.sourceFile,
    ]);
  }
  void result;
  return Papa.unparse(rows);
}
