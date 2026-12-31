// server.ts
import crypto3 from "crypto";
import dotenv from "dotenv";
import express from "express";
import multer from "multer";
import path3 from "path";
import { fileURLToPath } from "url";

// server/analyzer.ts
import crypto from "crypto";
import Papa from "papaparse";
var LOCKDOWN_CUTOFF_ISO = "2020-03-25";
var MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
var MONTH_MAP = {
  jan: 0,
  january: 0,
  feb: 1,
  february: 1,
  mar: 2,
  march: 2,
  apr: 3,
  april: 3,
  may: 4,
  jun: 5,
  june: 5,
  jul: 6,
  july: 6,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  dec: 11,
  december: 11
};
function round2(n) {
  return Math.round(n * 100) / 100;
}
function mean(vals) {
  if (vals.length === 0) return 0;
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}
function median(vals) {
  if (vals.length === 0) return 0;
  const sorted = [...vals].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}
function formatMonthLabel(monthKey) {
  const [y, m] = monthKey.split("-").map(Number);
  if (!y || !m) return monthKey;
  return `${MONTH_SHORT[m - 1] ?? m} ${y}`;
}
function parseFlexibleDate(raw) {
  const s = raw.trim();
  if (!s) return null;
  let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (m) {
    const year = Number(m[1]);
    const month = Number(m[2]);
    const day = Number(m[3]);
    if (isValidCalendarDate(year, month, day)) {
      return toIso(year, month, day);
    }
  }
  m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    const year = Number(m[3]);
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
  m = s.match(/^(\d{1,2})[-\s]+([A-Za-z]+)[-\s,]+(\d{2,4})$/);
  if (m) {
    const day = Number(m[1]);
    const monthIdx = MONTH_MAP[m[2].toLowerCase()];
    let year = Number(m[3]);
    if (year < 100) year += year >= 70 ? 1900 : 2e3;
    if (monthIdx !== void 0 && isValidCalendarDate(year, monthIdx + 1, day)) {
      return toIso(year, monthIdx + 1, day);
    }
  }
  m = s.match(/^([A-Za-z]+)[-\s]+(\d{4})$/);
  if (m) {
    const monthIdx = MONTH_MAP[m[1].toLowerCase()];
    const year = Number(m[2]);
    if (monthIdx !== void 0) {
      return toIso(year, monthIdx + 1, 1);
    }
  }
  if (/\d{4}/.test(s)) {
    const ts = Date.parse(s);
    if (!Number.isNaN(ts)) {
      const d = new Date(ts);
      return toIso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
    }
  }
  return null;
}
function isValidCalendarDate(year, month, day) {
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}
function toIso(year, month, day) {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}
function parseNumeric(raw) {
  const cleaned = raw.trim().replace(/,/g, "").replace(/%$/, "");
  if (!cleaned || cleaned.toLowerCase() === "na" || cleaned.toLowerCase() === "nan" || cleaned.toLowerCase() === "null") {
    return null;
  }
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}
function isMissingValue(raw) {
  if (raw === void 0 || raw === null) return true;
  const t = raw.trim().toLowerCase();
  return t === "" || t === "na" || t === "n/a" || t === "nan" || t === "null" || t === "none";
}
function hasEdgeWhitespace(val) {
  return val.length > 0 && val !== val.trim();
}
function detectColumns(trimmedHeaders) {
  const find = (patterns) => {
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
      /rate/
    ]),
    employedColumn: find([/estimated employed/, /^employed$/, /employment count/, /employed/]),
    labourParticipationColumn: find([
      /labour participation/,
      /labor participation/,
      /lpr/,
      /participation rate/
    ]),
    frequencyColumn: find([/^frequency$/, /frequency/, /freq/])
  };
}
function inferColumnType(values) {
  const nonEmpty = values.filter((v) => !isMissingValue(v));
  if (nonEmpty.length === 0) return "empty";
  const sample = nonEmpty.slice(0, 200);
  const numCount = sample.filter((v) => parseNumeric(v) !== null).length;
  if (numCount / sample.length >= 0.85) return "number";
  const dateCount = sample.filter((v) => parseFlexibleDate(v) !== null).length;
  if (dateCount / sample.length >= 0.85) return "date";
  return "string";
}
function parseCsvRaw(fileName, csvText, sizeBytes) {
  const cleanText = csvText.replace(/^\uFEFF/, "");
  const result = Papa.parse(cleanText, {
    header: false,
    skipEmptyLines: false
  });
  const matrix = result.data.filter((r) => Array.isArray(r));
  if (matrix.length === 0) {
    return { fileName, sizeBytes, headers: [], rows: [] };
  }
  const rawHeaders = matrix[0].map((h, i) => {
    const val = typeof h === "string" ? h : "";
    return val.length === 0 ? `column_${i + 1}` : val;
  });
  const rows = [];
  for (let i = 1; i < matrix.length; i++) {
    const line = matrix[i];
    if (line.length === 1 && (line[0] ?? "") === "" && i === matrix.length - 1) {
      continue;
    }
    const obj = {};
    for (let c = 0; c < rawHeaders.length; c++) {
      obj[rawHeaders[c]] = typeof line[c] === "string" ? line[c] : "";
    }
    rows.push(obj);
  }
  return { fileName, sizeBytes, headers: rawHeaders, rows };
}
function inspectRawFile(parsed) {
  const { fileName, sizeBytes, headers, rows } = parsed;
  const trimmedHeaders = headers.map((h) => h.trim());
  const detectedColumns = detectColumns(trimmedHeaders);
  const rawSeen = /* @__PURE__ */ new Set();
  let duplicateRowsRaw = 0;
  const trimSeen = /* @__PURE__ */ new Set();
  let duplicateRowsAfterTrim = 0;
  let completelyBlankRows = 0;
  for (const row of rows) {
    const vals = headers.map((h) => row[h] ?? "");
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
  const columns = headers.map((rawName) => {
    const trimmedName = rawName.trim();
    const hasStray = hasEdgeWhitespace(rawName);
    if (hasStray) strayWhitespaceHeaderCount++;
    const values = rows.map((r) => r[rawName] ?? "");
    const missingCount = values.filter((v) => isMissingValue(v)).length;
    const nonNullCount = values.length - missingCount;
    const distinctSet = /* @__PURE__ */ new Set();
    const strayExamplesSet = /* @__PURE__ */ new Set();
    let strayCount = 0;
    const samples = [];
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
      missingPercent: values.length > 0 ? round2(missingCount / values.length * 100) : 0,
      distinctCount: distinctSet.size,
      straySpaceValueCount: strayCount,
      straySpaceExamples: Array.from(strayExamplesSet),
      sampleValues: samples
    };
  });
  const dateRawHeader = detectedColumns.dateColumn ? headers.find((h) => h.trim() === detectedColumns.dateColumn) ?? null : null;
  let minDate = null;
  let maxDate = null;
  let unparseableDateCount = 0;
  const monthSet = /* @__PURE__ */ new Set();
  if (dateRawHeader) {
    for (const row of rows) {
      const val = row[dateRawHeader] ?? "";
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
    calendarDays = Math.max(0, Math.round(diffMs / 864e5));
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
      spansTwoFullYears: calendarDays >= 730 && monthSet.size >= 24
    },
    detectedColumns,
    previewRows: rows.slice(0, 8)
  };
}
function runFullAnalysis(rawFiles) {
  const cleaningLog = [];
  let totalRawRows = 0;
  let headersTrimmed = 0;
  let cellSpacesTrimmed = 0;
  let blankRowsDropped = 0;
  let duplicatesDropped = 0;
  let invalidDateOrRateDropped = 0;
  let areaNormalized = 0;
  const cleanedRows = [];
  const dedupKeys = /* @__PURE__ */ new Set();
  for (const file of rawFiles) {
    totalRawRows += file.rows.length;
    const rawToTrim = /* @__PURE__ */ new Map();
    const trimmedHeaders = file.headers.map((h) => {
      const t = h.trim();
      if (t !== h) headersTrimmed++;
      rawToTrim.set(h, t);
      return t;
    });
    const detected = detectColumns(trimmedHeaders);
    const colIndex = (name) => name ? file.headers.find((h) => h.trim() === name) ?? null : null;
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
      const values = file.headers.map((h) => rawRow[h] ?? "");
      if (values.every((v) => isMissingValue(v))) {
        blankRowsDropped++;
        continue;
      }
      for (const v of values) {
        if (hasEdgeWhitespace(v)) cellSpacesTrimmed++;
      }
      const dateIso = parseFlexibleDate(rawRow[dateKey] ?? "");
      const rateVal = parseNumeric(rawRow[rateKey] ?? "");
      const regionVal = regionKey ? (rawRow[regionKey] ?? "").trim() : "Unspecified";
      if (!dateIso || rateVal === null || rateVal < 0 || rateVal > 100 || !regionVal) {
        invalidDateOrRateDropped++;
        continue;
      }
      let areaVal = null;
      if (areaKey) {
        const rawArea = (rawRow[areaKey] ?? "").trim();
        if (rawArea) {
          const lower = rawArea.toLowerCase();
          if (lower === "rural") {
            if (rawArea !== "Rural") areaNormalized++;
            areaVal = "Rural";
          } else if (lower === "urban") {
            if (rawArea !== "Urban") areaNormalized++;
            areaVal = "Urban";
          } else {
            areaVal = rawArea;
          }
        }
      }
      const employedVal = empKey ? parseNumeric(rawRow[empKey] ?? "") : null;
      const lprVal = lprKey ? parseNumeric(rawRow[lprKey] ?? "") : null;
      const freqVal = freqKey ? (rawRow[freqKey] ?? "").trim() || null : null;
      const dedupKey = `${dateIso}|${regionVal.toLowerCase()}|${(areaVal ?? "").toLowerCase()}|${rateVal.toFixed(4)}`;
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
        period: dateIso < LOCKDOWN_CUTOFF_ISO ? "pre" : "post",
        sourceFile: file.fileName
      });
    }
  }
  cleaningLog.push(
    {
      step: 1,
      title: "Trim column headers",
      detail: "Removed leading and trailing whitespace from column header names so lookups match consistently.",
      affectedCount: headersTrimmed
    },
    {
      step: 2,
      title: "Trim string cell values",
      detail: "Stripped stray leading and trailing whitespace inside text, date, and numeric cell strings.",
      affectedCount: cellSpacesTrimmed
    },
    {
      step: 3,
      title: "Drop completely blank rows",
      detail: "Removed rows where every column was empty, NA, or whitespace-only.",
      affectedCount: blankRowsDropped
    },
    {
      step: 4,
      title: "Standardize dates & coerce numerics",
      detail: "Parsed Indian DD-MM-YYYY / ISO / named-month dates to ISO YYYY-MM-DD and dropped rows lacking valid date, region, or unemployment rate (0\u2013100%).",
      affectedCount: invalidDateOrRateDropped
    },
    {
      step: 5,
      title: "Normalize Area labels",
      detail: "Unified case variations of Rural and Urban categories where an Area column is present.",
      affectedCount: areaNormalized
    },
    {
      step: 6,
      title: "Remove duplicate records",
      detail: "Deduplicated records sharing the exact same date, state/region, area, and unemployment rate.",
      affectedCount: duplicatesDropped
    }
  );
  if (cleanedRows.length === 0) {
    throw new Error(
      "No valid rows remained after cleaning. Please verify your CSV contains a recognizable date column and unemployment rate column."
    );
  }
  cleanedRows.sort((a, b) => a.date.localeCompare(b.date) || a.region.localeCompare(b.region));
  const allRates = cleanedRows.map((r) => r.rate);
  const nationalMeanSimple = round2(mean(allRates));
  const nationalMedian = round2(median(allRates));
  const hasEmployedWeights = cleanedRows.some((r) => r.employed !== null && r.employed > 0);
  const computeWeightedMean = (rows) => {
    const valid = rows.filter((r) => r.employed !== null && r.employed > 0 && r.rate < 100);
    if (valid.length === 0) return null;
    let totalUnemployed = 0;
    let totalLf = 0;
    for (const r of valid) {
      const emp = r.employed;
      const u = r.rate / 100;
      const lf = emp / (1 - u);
      totalLf += lf;
      totalUnemployed += lf - emp;
    }
    return totalLf > 0 ? round2(totalUnemployed / totalLf * 100) : null;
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
  const calendarDays = Math.max(0, Math.round((Date.parse(maxDate) - Date.parse(minDate)) / 864e5));
  const hasAreaColumn = cleanedRows.some((r) => r.area !== null);
  const monthBuckets = /* @__PURE__ */ new Map();
  for (const r of cleanedRows) {
    const arr = monthBuckets.get(r.monthKey) ?? [];
    arr.push(r);
    monthBuckets.set(r.monthKey, arr);
  }
  const monthlyTrend = Array.from(monthBuckets.entries()).sort(([a], [b]) => a.localeCompare(b)).map(([monthKey, rows]) => {
    const rates = rows.map((r) => r.rate);
    const ruralRows = rows.filter((r) => r.area === "Rural");
    const urbanRows = rows.filter((r) => r.area === "Urban");
    const empRows = rows.filter((r) => r.employed !== null);
    const hasPre = rows.some((r) => r.period === "pre");
    const hasPost = rows.some((r) => r.period === "post");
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
      period: hasPre && hasPost ? "mixed" : hasPost ? "post" : "pre"
    };
  });
  const buildPeriodStats = (label, rows) => {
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
        peakRegion: null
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
      peakRegion: peak.region
    };
  };
  const preRows = cleanedRows.filter((r) => r.period === "pre");
  const postRows = cleanedRows.filter((r) => r.period === "post");
  const preLockdown = buildPeriodStats("Pre-lockdown (before 25 Mar 2020)", preRows);
  const postLockdown = buildPeriodStats("Post-lockdown (from 25 Mar 2020)", postRows);
  const deltaMeanPoints = preLockdown.meanRate !== null && postLockdown.meanRate !== null ? round2(postLockdown.meanRate - preLockdown.meanRate) : null;
  const stateBuckets = /* @__PURE__ */ new Map();
  for (const r of cleanedRows) {
    const arr = stateBuckets.get(r.region) ?? [];
    arr.push(r);
    stateBuckets.set(r.region, arr);
  }
  const stateBreakdown = Array.from(stateBuckets.entries()).map(([region, rows]) => {
    const rates = rows.map((r) => r.rate);
    const sPre = rows.filter((r) => r.period === "pre").map((r) => r.rate);
    const sPost = rows.filter((r) => r.period === "post").map((r) => r.rate);
    const sRural = rows.filter((r) => r.area === "Rural").map((r) => r.rate);
    const sUrban = rows.filter((r) => r.area === "Urban").map((r) => r.rate);
    const sEmp = rows.filter((r) => r.employed !== null).map((r) => r.employed);
    const sLpr = rows.filter((r) => r.lpr !== null).map((r) => r.lpr);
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
      avgLpr: sLpr.length > 0 ? round2(mean(sLpr)) : null
    };
  }).sort((a, b) => b.meanRate - a.meanRate);
  const areaBuckets = /* @__PURE__ */ new Map();
  for (const r of cleanedRows) {
    if (!r.area) continue;
    const arr = areaBuckets.get(r.area) ?? [];
    arr.push(r);
    areaBuckets.set(r.area, arr);
  }
  const areaSummary = Array.from(areaBuckets.entries()).map(([area, rows]) => {
    const rates = rows.map((r) => r.rate);
    const aPre = rows.filter((r) => r.period === "pre").map((r) => r.rate);
    const aPost = rows.filter((r) => r.period === "post").map((r) => r.rate);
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
      peakRegion: peak.region
    };
  }).sort((a, b) => a.area.localeCompare(b.area));
  const spansTwoFullYears = calendarDays >= 730 && monthlyTrend.length >= 24;
  let seasonalityPoints = [];
  let seasonalityReason = "";
  if (!spansTwoFullYears) {
    seasonalityReason = `Seasonality cannot be determined because the cleaned dataset spans ${calendarDays} days (${monthlyTrend.length} distinct month${monthlyTrend.length === 1 ? "" : "s"}, from ${minDate} to ${maxDate}), which is less than the required two full years (730 days / 24 months).`;
  } else {
    seasonalityReason = `Dataset spans ${calendarDays} days (${monthlyTrend.length} distinct months), meeting the two-full-year threshold for exploratory monthly averaging.`;
    const byMonthNum = /* @__PURE__ */ new Map();
    for (const r of cleanedRows) {
      const mNum = Number(r.monthKey.slice(5, 7));
      const entry = byMonthNum.get(mNum) ?? { rates: [], years: /* @__PURE__ */ new Set() };
      entry.rates.push(r.rate);
      entry.years.add(r.monthKey.slice(0, 4));
      byMonthNum.set(mNum, entry);
    }
    seasonalityPoints = Array.from(byMonthNum.entries()).sort(([a], [b]) => a - b).map(([mNum, entry]) => ({
      monthNumber: mNum,
      monthLabel: MONTH_SHORT[mNum - 1] ?? String(mNum),
      averageRate: round2(mean(entry.rates)),
      yearsObserved: entry.years.size
    }));
  }
  const insights = [];
  let insightIdx = 1;
  if (deltaMeanPoints !== null && preLockdown.meanRate !== null && postLockdown.meanRate !== null) {
    const dir = deltaMeanPoints >= 0 ? "higher" : "lower";
    insights.push({
      id: insightIdx++,
      title: "Step-change around the 25 March 2020 cutoff",
      finding: `Across all cleaned records, the simple state-level mean unemployment rate was ${Math.abs(deltaMeanPoints).toFixed(2)} percentage points ${dir} after 25 March 2020 (${postLockdown.meanRate.toFixed(2)}%, n=${postLockdown.recordCount}) compared with the pre-lockdown window (${preLockdown.meanRate.toFixed(2)}%, n=${preLockdown.recordCount}).`,
      metricCite: `${preLockdown.meanRate.toFixed(2)}% \u2192 ${postLockdown.meanRate.toFixed(2)}% (${deltaMeanPoints >= 0 ? "+" : ""}${deltaMeanPoints.toFixed(2)} pp)`,
      chartRef: "Pre vs Post Lockdown Chart",
      caveat: "Observational comparison around a calendar cutoff; it does not isolate lockdown policy from concurrent economic shocks."
    });
  } else {
    insights.push({
      id: insightIdx++,
      title: "Single-period coverage summary",
      finding: `All ${cleanedRows.length} cleaned observations fall within one side of the 25 March 2020 cutoff (${minDate} to ${maxDate}), with a simple mean rate of ${nationalMeanSimple.toFixed(2)}% and median of ${nationalMedian.toFixed(2)}%.`,
      metricCite: `Mean ${nationalMeanSimple.toFixed(2)}% \xB7 Median ${nationalMedian.toFixed(2)}%`,
      chartRef: "National Trend Chart",
      caveat: "A pre/post cutoff comparison requires records both before and on/after 25 March 2020."
    });
  }
  const peakMonth = monthlyTrend.reduce((best, p) => p.simpleMeanRate > best.simpleMeanRate ? p : best, monthlyTrend[0]);
  insights.push({
    id: insightIdx++,
    title: "Concentrated surge month and extreme reading",
    finding: `The highest monthly simple average across states occurred in ${peakMonth.label} at ${peakMonth.simpleMeanRate.toFixed(2)}% (${peakMonth.stateCount} states/regions observed). The single highest record was ${maxRow.rate.toFixed(2)}% in ${maxRow.region} on ${maxRow.date}.`,
    metricCite: `Peak month ${peakMonth.label}: ${peakMonth.simpleMeanRate.toFixed(2)}% \xB7 Single max: ${maxRow.rate.toFixed(2)}%`,
    chartRef: "National Trend Chart",
    caveat: "Rapid relief targeting requires state-level high-frequency monitoring because extreme readings can sit far above the national mean."
  });
  const highestState = stateBreakdown[0];
  const lowestState = stateBreakdown[stateBreakdown.length - 1];
  if (highestState && lowestState && highestState.region !== lowestState.region) {
    const spread = round2(highestState.meanRate - lowestState.meanRate);
    insights.push({
      id: insightIdx++,
      title: "Wide cross-state dispersion supports differentiated policy",
      finding: `Mean unemployment rates ranged from ${lowestState.meanRate.toFixed(2)}% in ${lowestState.region} (n=${lowestState.recordCount}) to ${highestState.meanRate.toFixed(2)}% in ${highestState.region} (n=${highestState.recordCount}), a spread of ${spread.toFixed(2)} percentage points.`,
      metricCite: `${highestState.region} ${highestState.meanRate.toFixed(2)}% vs ${lowestState.region} ${lowestState.meanRate.toFixed(2)}% (${spread.toFixed(2)} pp gap)`,
      chartRef: "State Breakdown Chart",
      caveat: "State averages reflect different observation counts and labour-force structures; uniform national averages mask local stress."
    });
  }
  const rural = areaSummary.find((a) => a.area === "Rural");
  const urban = areaSummary.find((a) => a.area === "Urban");
  if (rural && urban) {
    const gap = round2(urban.meanRate - rural.meanRate);
    const higherLabel = gap >= 0 ? "Urban" : "Rural";
    insights.push({
      id: insightIdx++,
      title: `${higherLabel} labour markets recorded higher average rates`,
      finding: `Over the observed period, Urban records averaged ${urban.meanRate.toFixed(2)}% (n=${urban.recordCount}) compared with ${rural.meanRate.toFixed(2)}% in Rural records (n=${rural.recordCount}), a difference of ${Math.abs(gap).toFixed(2)} percentage points.`,
      metricCite: `Urban ${urban.meanRate.toFixed(2)}% vs Rural ${rural.meanRate.toFixed(2)}% (${gap >= 0 ? "+" : ""}${gap.toFixed(2)} pp)`,
      chartRef: "Rural vs Urban Chart",
      caveat: "Aggregate Rural/Urban gaps combine differing state compositions and survey frequencies; this does not prove sector-level causation."
    });
  } else if (nationalMeanWeighted !== null) {
    const diff = round2(nationalMeanSimple - nationalMeanWeighted);
    insights.push({
      id: insightIdx++,
      title: "Unweighted mean differs from employment-weighted estimate",
      finding: `The simple unweighted average across state rows (${nationalMeanSimple.toFixed(2)}%) differs by ${Math.abs(diff).toFixed(2)} percentage points from the implied labour-force-weighted estimate (${nationalMeanWeighted.toFixed(2)}%).`,
      metricCite: `Simple ${nationalMeanSimple.toFixed(2)}% vs Weighted ${nationalMeanWeighted.toFixed(2)}%`,
      chartRef: "National Trend Chart",
      caveat: "Smaller states carry equal weight in a simple mean, which can shift headline policy readings."
    });
  }
  insights.push({
    id: insightIdx++,
    title: spansTwoFullYears ? "Multi-year horizon permits exploratory seasonality review" : "Insufficient horizon for seasonal adjustment claims",
    finding: spansTwoFullYears ? `Covering ${calendarDays} days across ${monthlyTrend.length} distinct months, the dataset supports comparing recurring calendar-month averages without extrapolating beyond observed years.` : `With only ${monthlyTrend.length} distinct months (${calendarDays} days, ${minDate} to ${maxDate}), recurring seasonal patterns cannot be separated from one-off shocks or trend shifts.`,
    metricCite: `${monthlyTrend.length} months \xB7 ${calendarDays} days`,
    chartRef: "Seasonality Assessment Panel",
    caveat: spansTwoFullYears ? "Calendar-month averages remain descriptive and can still be skewed by major shock years such as 2020." : "Policy planning should avoid attributing single-year monthly swings to recurring seasonal cycles until at least two full years are collected."
  });
  const averagingMethodologyNote = hasEmployedWeights ? "The primary trend plots the simple unweighted mean of state/region observations per month. A simple mean across states is NOT the official national unemployment rate because every state receives equal weight regardless of population or labour-force size. For comparison, this view also computes an implied labour-force-weighted rate reconstructed from Estimated Employed (LF = Employed / (1 - Rate/100))." : "The trend plots the simple unweighted mean of state/region observations per month. A simple mean across states is NOT the official national unemployment rate because every state receives equal weight regardless of labour-force size. No Estimated Employed column was detected to compute a weighted estimate.";
  return {
    analyzedAt: (/* @__PURE__ */ new Date()).toISOString(),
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
      spansTwoFullYears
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
      points: seasonalityPoints
    },
    insights: insights.slice(0, 5),
    cleanedPreview: cleanedRows.slice(0, 200)
  };
}
function generateCleanedCsv(rawFiles) {
  const result = runFullAnalysis(rawFiles);
  const rows = [
    ["date", "month", "region", "area", "unemployment_rate_pct", "estimated_employed", "labour_participation_rate_pct", "frequency", "period_vs_2020_03_25", "source_file"]
  ];
  const dedupKeys = /* @__PURE__ */ new Set();
  const allRows = [];
  for (const file of rawFiles) {
    const trimmedHeaders = file.headers.map((h) => h.trim());
    const detected = detectColumns(trimmedHeaders);
    const colKey = (name) => name ? file.headers.find((h) => h.trim() === name) ?? null : null;
    const dateKey = colKey(detected.dateColumn);
    const regionKey = colKey(detected.regionColumn);
    const areaKey = colKey(detected.areaColumn);
    const rateKey = colKey(detected.unemploymentRateColumn);
    const empKey = colKey(detected.employedColumn);
    const lprKey = colKey(detected.labourParticipationColumn);
    const freqKey = colKey(detected.frequencyColumn);
    if (!dateKey || !rateKey) continue;
    for (const rawRow of file.rows) {
      const dateIso = parseFlexibleDate(rawRow[dateKey] ?? "");
      const rateVal = parseNumeric(rawRow[rateKey] ?? "");
      const regionVal = regionKey ? (rawRow[regionKey] ?? "").trim() : "Unspecified";
      if (!dateIso || rateVal === null || rateVal < 0 || rateVal > 100 || !regionVal) continue;
      let areaVal = null;
      if (areaKey) {
        const rawArea = (rawRow[areaKey] ?? "").trim();
        if (rawArea) {
          areaVal = rawArea.toLowerCase() === "rural" ? "Rural" : rawArea.toLowerCase() === "urban" ? "Urban" : rawArea;
        }
      }
      const dedupKey = `${dateIso}|${regionVal.toLowerCase()}|${(areaVal ?? "").toLowerCase()}|${rateVal.toFixed(4)}`;
      if (dedupKeys.has(dedupKey)) continue;
      dedupKeys.add(dedupKey);
      allRows.push({
        date: dateIso,
        monthKey: dateIso.slice(0, 7),
        region: regionVal,
        area: areaVal,
        rate: round2(rateVal),
        employed: empKey ? (() => {
          const v = parseNumeric(rawRow[empKey] ?? "");
          return v !== null ? Math.round(v) : null;
        })() : null,
        lpr: lprKey ? (() => {
          const v = parseNumeric(rawRow[lprKey] ?? "");
          return v !== null ? round2(v) : null;
        })() : null,
        frequency: freqKey ? (rawRow[freqKey] ?? "").trim() || null : null,
        period: dateIso < LOCKDOWN_CUTOFF_ISO ? "pre" : "post",
        sourceFile: file.fileName
      });
    }
  }
  allRows.sort((a, b) => a.date.localeCompare(b.date) || a.region.localeCompare(b.region));
  for (const r of allRows) {
    rows.push([
      r.date,
      r.monthKey,
      r.region,
      r.area ?? "",
      String(r.rate),
      r.employed !== null ? String(r.employed) : "",
      r.lpr !== null ? String(r.lpr) : "",
      r.frequency ?? "",
      r.period === "pre" ? "pre_lockdown" : "post_lockdown",
      r.sourceFile
    ]);
  }
  void result;
  return Papa.unparse(rows);
}

// server/authStore.ts
import crypto2 from "crypto";
import fs from "fs";
import path from "path";
var DATA_DIR = process.env.VERCEL ? path.join("/tmp", "india-labour-observatory-data") : path.resolve(process.cwd(), ".data");
var USERS_FILE = path.join(DATA_DIR, "users.json");
var DATASETS_DIR = path.join(DATA_DIR, "datasets");
var SESSION_SECRET = process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16 ? process.env.SESSION_SECRET : crypto2.randomBytes(32).toString("hex");
var TOKEN_TTL_MS = 24 * 60 * 60 * 1e3;
function ensureDirs() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DATASETS_DIR)) fs.mkdirSync(DATASETS_DIR, { recursive: true });
}
function readUsers() {
  ensureDirs();
  if (!fs.existsSync(USERS_FILE)) return [];
  try {
    const raw = fs.readFileSync(USERS_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
function writeUsers(users) {
  ensureDirs();
  fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2), "utf8");
}
function hashPassword(password, salt) {
  const s = salt ?? crypto2.randomBytes(16).toString("hex");
  const derived = crypto2.scryptSync(password, s, 64).toString("hex");
  return { hash: derived, salt: s };
}
function verifyPassword(password, expectedHash, salt) {
  const { hash } = hashPassword(password, salt);
  const a = Buffer.from(hash, "hex");
  const b = Buffer.from(expectedHash, "hex");
  if (a.length !== b.length) return false;
  return crypto2.timingSafeEqual(a, b);
}
function createSessionToken(user) {
  const payload = {
    sub: user.id,
    email: user.email,
    name: user.name,
    exp: Date.now() + TOKEN_TTL_MS
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto2.createHmac("sha256", SESSION_SECRET).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}
function verifySessionToken(token) {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto2.createHmac("sha256", SESSION_SECRET).update(encoded).digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto2.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    if (!payload || typeof payload.sub !== "string" || typeof payload.exp !== "number") return null;
    if (Date.now() > payload.exp) return null;
    const users = readUsers();
    const user = users.find((u) => u.id === payload.sub);
    if (!user) return null;
    return { id: user.id, name: user.name, email: user.email, createdAt: user.createdAt };
  } catch {
    return null;
  }
}
function registerUser(name, email, password) {
  const cleanName = name.trim();
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanName || cleanName.length < 2) {
    throw new Error("Please enter a name with at least 2 characters.");
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error("Please enter a valid email address.");
  }
  if (password.length < 8) {
    throw new Error("Password must be at least 8 characters.");
  }
  const users = readUsers();
  if (users.some((u) => u.email === cleanEmail)) {
    throw new Error("An account with that email already exists. Please sign in.");
  }
  const { hash, salt } = hashPassword(password);
  const stored = {
    id: crypto2.randomUUID(),
    name: cleanName.slice(0, 80),
    email: cleanEmail,
    passwordHash: hash,
    passwordSalt: salt,
    createdAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  users.push(stored);
  writeUsers(users);
  const user = { id: stored.id, name: stored.name, email: stored.email, createdAt: stored.createdAt };
  return { user, token: createSessionToken(user) };
}
function loginUser(email, password) {
  const cleanEmail = email.trim().toLowerCase();
  const users = readUsers();
  const found = users.find((u) => u.email === cleanEmail);
  if (!found || !verifyPassword(password, found.passwordHash, found.passwordSalt)) {
    throw new Error("Invalid email or password.");
  }
  const user = { id: found.id, name: found.name, email: found.email, createdAt: found.createdAt };
  return { user, token: createSessionToken(user) };
}
function datasetFilePath(id) {
  if (!/^[a-f0-9-]{36}$/i.test(id)) {
    throw new Error("Invalid dataset identifier.");
  }
  ensureDirs();
  const resolved = path.resolve(DATASETS_DIR, `${id}.json`);
  if (!resolved.startsWith(DATASETS_DIR + path.sep)) {
    throw new Error("Invalid dataset path.");
  }
  return resolved;
}
function toDatasetSummary(rec) {
  return {
    id: rec.id,
    name: rec.name,
    ownerId: rec.ownerId,
    ownerName: rec.ownerName,
    uploadedAt: rec.uploadedAt,
    approvedAt: rec.approvedAt,
    status: rec.status,
    fileCount: rec.fileCount,
    totalRowsRaw: rec.totalRowsRaw,
    fileNames: rec.fileNames,
    inspections: rec.inspections,
    analysis: rec.analysis
  };
}
function saveDataset(rec) {
  const fp = datasetFilePath(rec.id);
  fs.writeFileSync(fp, JSON.stringify(rec), "utf8");
}
function getDataset(id) {
  try {
    const fp = datasetFilePath(id);
    if (!fs.existsSync(fp)) return null;
    const raw = fs.readFileSync(fp, "utf8");
    return JSON.parse(raw);
  } catch {
    return null;
  }
}
function deleteDataset(id) {
  try {
    const fp = datasetFilePath(id);
    if (!fs.existsSync(fp)) return false;
    fs.unlinkSync(fp);
    return true;
  } catch {
    return false;
  }
}
function listDatasets() {
  ensureDirs();
  const entries = fs.readdirSync(DATASETS_DIR).filter((f) => f.endsWith(".json"));
  const summaries = [];
  for (const file of entries) {
    const fp = path.resolve(DATASETS_DIR, file);
    if (!fp.startsWith(DATASETS_DIR + path.sep)) continue;
    try {
      const rec = JSON.parse(fs.readFileSync(fp, "utf8"));
      summaries.push(toDatasetSummary(rec));
    } catch {
    }
  }
  return summaries.sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
}

// server/repoCatalog.ts
import fs2 from "fs";
import path2 from "path";
var ROOT_DIR = path2.resolve(process.cwd());
var EXCLUDED_TOP_LEVEL = /* @__PURE__ */ new Set([
  "node_modules",
  "dist",
  ".git",
  ".data",
  "bun.lock",
  "package-lock.json",
  "server.ts",
  "server",
  "src",
  "index.html",
  "metadata.json",
  "package.json",
  "tsconfig.json",
  "vite.config.ts"
]);
var EXCLUDED_EXTENSIONS = /* @__PURE__ */ new Set([".pyc", ".pyo", ".sqlite3", ".env"]);
function categorizePath(relPath) {
  if (relPath === "main.py" || relPath === "requirements.txt" || relPath === "pyproject.toml" || relPath.startsWith("reports/")) {
    return "Python Analysis";
  }
  if (relPath === "manage.py" || relPath === "build.sh" || relPath.startsWith("backend/") || relPath.startsWith("analysis_app/") || relPath.startsWith("templates/") || relPath.startsWith("static/") || relPath.startsWith("media/")) {
    return "Django Backend";
  }
  if (relPath === "config.yaml" || relPath === "Makefile" || relPath.startsWith("data/") || relPath.startsWith("notebooks/") || relPath.startsWith("ml_src/") || relPath.startsWith("models/")) {
    return "ML Pipeline";
  }
  if (relPath.startsWith("tests/") || relPath.startsWith("docs/") || relPath.startsWith("scripts/") || relPath.startsWith("config/")) {
    return "Docs & Tests";
  }
  return "Root & DevOps";
}
function isAllowedRelativePath(relPath) {
  if (!relPath || relPath.includes("..") || path2.isAbsolute(relPath)) return false;
  const normalized = relPath.replace(/\\/g, "/");
  if (normalized === ".env" || normalized.endsWith("/.env")) return false;
  const parts = normalized.split("/");
  if (EXCLUDED_TOP_LEVEL.has(parts[0])) return false;
  if (parts.some((p) => p === "__pycache__" || p === "node_modules" || p === ".git")) return false;
  const ext = path2.extname(normalized).toLowerCase();
  if (EXCLUDED_EXTENSIONS.has(ext)) return false;
  return true;
}
function walkDir(dir, results) {
  if (!fs2.existsSync(dir)) return;
  const entries = fs2.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const abs = path2.join(dir, entry.name);
    const rel = path2.relative(ROOT_DIR, abs).replace(/\\/g, "/");
    if (!isAllowedRelativePath(rel)) continue;
    if (entry.isDirectory()) {
      walkDir(abs, results);
    } else if (entry.isFile()) {
      const stat = fs2.statSync(abs);
      if (stat.size <= 512e3) {
        results.push({
          path: rel,
          category: categorizePath(rel),
          sizeBytes: stat.size
        });
      }
    }
  }
}
function listRepoFiles() {
  const results = [];
  walkDir(ROOT_DIR, results);
  return results.sort((a, b) => a.category.localeCompare(b.category) || a.path.localeCompare(b.path));
}
function readRepoFile(relPath) {
  if (!isAllowedRelativePath(relPath)) return null;
  const resolved = path2.resolve(ROOT_DIR, relPath);
  if (!resolved.startsWith(ROOT_DIR + path2.sep)) return null;
  if (!fs2.existsSync(resolved)) return null;
  const stat = fs2.statSync(resolved);
  if (!stat.isFile() || stat.size > 512e3) return null;
  return {
    path: relPath.replace(/\\/g, "/"),
    content: fs2.readFileSync(resolved, "utf8"),
    category: categorizePath(relPath.replace(/\\/g, "/"))
  };
}

// server.ts
dotenv.config();
var __filename = fileURLToPath(import.meta.url);
var __dirname = path3.dirname(__filename);
var app = express();
var PORT = Number(process.env.PORT ?? 3e3);
app.set("trust proxy", 1);
app.use(express.json({ limit: "10mb" }));
var upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024,
    // 10 MB per file
    files: 5
  },
  fileFilter: (_req, file, cb) => {
    const ext = path3.extname(file.originalname).toLowerCase();
    if (ext !== ".csv") {
      cb(new Error("Only .csv files are accepted."));
      return;
    }
    cb(null, true);
  }
});
function requireAuth(req, res, next) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) {
    res.status(401).json({ error: "Authentication required. Please sign in to continue." });
    return;
  }
  const token = header.slice("Bearer ".length).trim();
  const user = verifySessionToken(token);
  if (!user) {
    res.status(401).json({ error: "Your session has expired or is invalid. Please sign in again." });
    return;
  }
  req.user = user;
  next();
}
app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});
app.post("/api/auth/register", (req, res) => {
  try {
    const name = typeof req.body?.name === "string" ? req.body.name : "";
    const email = typeof req.body?.email === "string" ? req.body.email : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    const result = registerUser(name, email, password);
    res.status(201).json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Unable to create account." });
  }
});
app.post("/api/auth/login", (req, res) => {
  try {
    const email = typeof req.body?.email === "string" ? req.body.email : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    const result = loginUser(email, password);
    res.json(result);
  } catch (err) {
    res.status(401).json({ error: err instanceof Error ? err.message : "Invalid credentials." });
  }
});
app.get("/api/auth/me", requireAuth, (req, res) => {
  res.json({ user: req.user });
});
app.get("/api/datasets", (_req, res) => {
  res.json({ datasets: listDatasets() });
});
app.get("/api/datasets/:id", (req, res) => {
  const rec = getDataset(req.params.id);
  if (!rec) {
    res.status(404).json({ error: "Dataset not found." });
    return;
  }
  res.json({ dataset: toDatasetSummary(rec) });
});
app.post(
  "/api/datasets",
  requireAuth,
  (req, res, next) => {
    upload.array("files", 5)(req, res, (err) => {
      if (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : "File upload failed." });
        return;
      }
      next();
    });
  },
  (req, res) => {
    try {
      const files = req.files ?? [];
      if (files.length === 0) {
        res.status(400).json({ error: "Please select at least one CSV file to upload." });
        return;
      }
      const rawName = typeof req.body?.name === "string" ? req.body.name.trim() : "";
      const defaultName = files.length === 1 ? path3.basename(files[0].originalname, path3.extname(files[0].originalname)) : `India Unemployment Batch (${files.length} files)`;
      const datasetName = (rawName || defaultName).slice(0, 120);
      const parsedFiles = files.map((file) => {
        const safeFileName = path3.basename(file.originalname).replace(/[^\w.\-\s()]/g, "_").slice(0, 120);
        const text = file.buffer.toString("utf8");
        return parseCsvRaw(safeFileName, text, file.size);
      });
      const inspections = parsedFiles.map((pf) => inspectRawFile(pf));
      const totalRowsRaw = parsedFiles.reduce((sum, pf) => sum + pf.rows.length, 0);
      if (totalRowsRaw === 0) {
        res.status(400).json({ error: "The uploaded CSV file(s) contain no data rows." });
        return;
      }
      const user = req.user;
      const record = {
        id: crypto3.randomUUID(),
        name: datasetName,
        ownerId: user.id,
        ownerName: user.name,
        uploadedAt: (/* @__PURE__ */ new Date()).toISOString(),
        approvedAt: null,
        // Always pause in awaiting_approval so user verifies inspection before analysis runs
        status: "awaiting_approval",
        fileCount: parsedFiles.length,
        totalRowsRaw,
        fileNames: parsedFiles.map((f) => f.fileName),
        inspections,
        analysis: null,
        rawFiles: parsedFiles
      };
      saveDataset(record);
      res.status(201).json({ dataset: toDatasetSummary(record) });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Could not inspect uploaded CSV files." });
    }
  }
);
app.post("/api/datasets/:id/approve", requireAuth, (req, res) => {
  const user = req.user;
  const rec = getDataset(req.params.id);
  if (!rec) {
    res.status(404).json({ error: "Dataset not found." });
    return;
  }
  if (rec.ownerId !== user.id) {
    res.status(403).json({ error: "Only the user who uploaded this dataset can approve and analyze it." });
    return;
  }
  try {
    const analysis = runFullAnalysis(rec.rawFiles);
    rec.analysis = analysis;
    rec.status = "analyzed";
    rec.approvedAt = (/* @__PURE__ */ new Date()).toISOString();
    saveDataset(rec);
    res.json({ dataset: toDatasetSummary(rec) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Analysis failed on this dataset." });
  }
});
app.get("/api/datasets/:id/cleaned.csv", (req, res) => {
  const rec = getDataset(req.params.id);
  if (!rec || rec.status !== "analyzed") {
    res.status(404).json({ error: "Cleaned dataset is only available after inspection approval and analysis." });
    return;
  }
  try {
    const csv = generateCleanedCsv(rec.rawFiles);
    const safeName = rec.name.replace(/[^\w\-]/g, "_").slice(0, 60) || "india_unemployment";
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${safeName}_cleaned.csv"`);
    res.send(csv);
  } catch {
    res.status(500).json({ error: "Could not export cleaned CSV." });
  }
});
app.delete("/api/datasets/:id", requireAuth, (req, res) => {
  const user = req.user;
  const rec = getDataset(req.params.id);
  if (!rec) {
    res.status(404).json({ error: "Dataset not found." });
    return;
  }
  if (rec.ownerId !== user.id) {
    res.status(403).json({ error: "Only the dataset owner can delete this dataset." });
    return;
  }
  deleteDataset(rec.id);
  res.json({ deleted: true, id: rec.id });
});
app.get("/api/repo/files", (_req, res) => {
  res.json({ files: listRepoFiles() });
});
app.get("/api/repo/file", (req, res) => {
  const relPath = typeof req.query.path === "string" ? req.query.path : "";
  const file = readRepoFile(relPath);
  if (!file) {
    res.status(404).json({ error: "Requested file is not available." });
    return;
  }
  res.json(file);
});
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path3.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path3.join(distDir, "index.html"));
    });
  }
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`India Labour Observatory server running on port ${PORT}`);
  });
}
if (!process.env.VERCEL) {
  startServer();
}
var server_default = app;
export {
  server_default as default
};
