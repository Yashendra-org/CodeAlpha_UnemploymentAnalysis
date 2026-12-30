"""
India Unemployment Analysis Pipeline (main.py)
----------------------------------------------
Two-stage workflow:
  1. Inspect every raw CSV file (preserving stray leading/trailing spaces) and print:
     columns, inferred types, date range, missing values, raw & trimmed duplicates,
     and stray whitespace anomalies. Wait for explicit user OK before analysing.
  2. Clean the data with a step-by-step audit log, generate saved PNG charts under
     reports/figures/, write cleaned CSV under data/processed/, and print 4-5
     data-bound, non-causal policy insights using only numbers from the actual run.

Usage:
  python main.py data/raw/*.csv
  python main.py --inspect-only data/raw/Unemployment_in_India.csv
  python main.py --yes data/raw/Unemployment_in_India.csv
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

LOCKDOWN_CUTOFF = pd.Timestamp("2020-03-25")
OUTPUT_FIG_DIR = Path("reports/figures")
PROCESSED_DIR = Path("data/processed")
SUMMARY_PATH = Path("reports/analysis_summary.json")


def detect_column(columns: List[str], keywords: List[str]) -> Optional[str]:
    lowered = {c.strip().lower(): c.strip() for c in columns}
    for kw in keywords:
        for low_name, orig_trimmed in lowered.items():
            if kw in low_name:
                return orig_trimmed
    return None


def parse_dates_flexible(series: pd.Series) -> pd.Series:
    """Parse DD-MM-YYYY Indian survey dates first, falling back to ISO/mixed formats."""
    cleaned = series.astype(str).str.strip()
    cleaned = cleaned.replace({"": np.nan, "nan": np.nan, "NaN": np.nan, "None": np.nan})
    parsed = pd.to_datetime(cleaned, dayfirst=True, errors="coerce", format="mixed")
    return parsed


def inspect_csv(path: Path) -> Dict:
    """Inspect a CSV file raw without mutating column names or cell whitespace."""
    df_raw = pd.read_csv(path, dtype=str, keep_default_na=False)
    raw_cols = list(df_raw.columns)
    trimmed_cols = [c.strip() for c in raw_cols]

    stray_header_cols = [
        {"raw": repr(c), "trimmed": c.strip()} for c in raw_cols if c != c.strip()
    ]

    column_reports = []
    total_stray_cells = 0
    for col in raw_cols:
        series = df_raw[col]
        is_missing = series.str.strip().str.lower().isin(["", "na", "n/a", "nan", "null", "none"])
        missing_count = int(is_missing.sum())
        non_empty = series[~is_missing]

        stray_mask = non_empty != non_empty.str.strip()
        stray_count = int(stray_mask.sum())
        total_stray_cells += stray_count
        stray_examples = [repr(v) for v in non_empty[stray_mask].unique()[:3]]

        num_try = pd.to_numeric(
            non_empty.str.strip().str.replace(",", "", regex=False).str.rstrip("%"),
            errors="coerce",
        )
        if len(non_empty) == 0:
            inferred_type = "empty"
        elif num_try.notna().mean() >= 0.85:
            inferred_type = "number"
        elif parse_dates_flexible(non_empty).notna().mean() >= 0.85:
            inferred_type = "date"
        else:
            inferred_type = "string"

        column_reports.append(
            {
                "raw_name": col,
                "trimmed_name": col.strip(),
                "has_stray_header_space": col != col.strip(),
                "inferred_type": inferred_type,
                "missing_count": missing_count,
                "missing_pct": round((missing_count / max(len(df_raw), 1)) * 100, 2),
                "stray_value_space_count": stray_count,
                "stray_value_examples": stray_examples,
            }
        )

    blank_rows = int(
        df_raw.apply(lambda r: all(str(v).strip() == "" for v in r), axis=1).sum()
    )
    dup_raw = int(df_raw.duplicated().sum())
    df_trim = df_raw.apply(lambda s: s.str.strip())
    dup_trimmed = int(df_trim.duplicated().sum())

    date_col_name = detect_column(trimmed_cols, ["date", "month", "period"])
    date_min, date_max, span_days, distinct_months = None, None, 0, 0
    if date_col_name:
        raw_date_col = next(c for c in raw_cols if c.strip() == date_col_name)
        dt = parse_dates_flexible(df_raw[raw_date_col]).dropna()
        if not dt.empty:
            date_min = dt.min().strftime("%Y-%m-%d")
            date_max = dt.max().strftime("%Y-%m-%d")
            span_days = int((dt.max() - dt.min()).days)
            distinct_months = int(dt.dt.to_period("M").nunique())

    return {
        "file": str(path),
        "rows": int(len(df_raw)),
        "columns": int(len(raw_cols)),
        "stray_header_columns": stray_header_cols,
        "total_stray_cells": total_stray_cells,
        "blank_rows": blank_rows,
        "duplicate_rows_raw": dup_raw,
        "duplicate_rows_after_trim": dup_trimmed,
        "date_column": date_col_name,
        "date_min": date_min,
        "date_max": date_max,
        "calendar_days": span_days,
        "distinct_months": distinct_months,
        "spans_two_full_years": span_days >= 730 and distinct_months >= 24,
        "column_reports": column_reports,
    }


def print_inspection(report: Dict) -> None:
    print("=" * 72)
    print(f"FILE INSPECTION: {report['file']}")
    print(f"Rows: {report['rows']} | Columns: {report['columns']}")
    print(
        f"Date range: {report['date_min']} -> {report['date_max']} "
        f"({report['calendar_days']} days, {report['distinct_months']} months)"
    )
    print(
        f"Duplicates: {report['duplicate_rows_raw']} raw | "
        f"{report['duplicate_rows_after_trim']} after trim | "
        f"Completely blank rows: {report['blank_rows']}"
    )
    print(f"Stray header whitespace columns: {len(report['stray_header_columns'])}")
    print(f"Stray cell whitespace count: {report['total_stray_cells']}")
    print("-" * 72)
    for c in report["column_reports"]:
        flag = " [HEADER SPACE]" if c["has_stray_header_space"] else ""
        print(
            f"  - {c['raw_name']!r}{flag} | type={c['inferred_type']} | "
            f"missing={c['missing_count']} ({c['missing_pct']}%) | "
            f"stray_value_spaces={c['stray_value_space_count']}"
        )
        if c["stray_value_examples"]:
            print(f"      examples: {', '.join(c['stray_value_examples'])}")
    print("=" * 72)


def clean_files(paths: List[Path]) -> Tuple[pd.DataFrame, List[Dict]]:
    cleaning_log: List[Dict] = []
    frames: List[pd.DataFrame] = []

    raw_total = 0
    headers_trimmed = 0
    cells_trimmed = 0
    blanks_dropped = 0
    invalid_dropped = 0
    area_normalized = 0

    for path in paths:
        df = pd.read_csv(path, dtype=str, keep_default_na=False)
        raw_total += len(df)

        # Step 1: Trim header names
        new_cols = []
        for c in df.columns:
            t = c.strip()
            if t != c:
                headers_trimmed += 1
            new_cols.append(t)
        df.columns = new_cols

        # Step 2: Trim string cell values
        for col in df.columns:
            before = df[col]
            after = before.str.strip()
            cells_trimmed += int((before != after).sum())
            df[col] = after

        # Step 3: Drop completely blank rows
        blank_mask = df.apply(lambda r: all(str(v).strip() == "" for v in r), axis=1)
        blanks_dropped += int(blank_mask.sum())
        df = df[~blank_mask].copy()

        # Detect standard columns
        cols = list(df.columns)
        date_col = detect_column(cols, ["date", "month", "period"])
        region_col = detect_column(cols, ["region", "state", "territory"])
        rate_col = detect_column(cols, ["estimated unemployment rate", "unemployment rate", "unemp", "rate"])
        area_col = detect_column(cols, ["area", "rural", "urban", "sector"])
        emp_col = detect_column(cols, ["estimated employed", "employed"])
        lpr_col = detect_column(cols, ["labour participation", "labor participation", "lpr"])

        if not date_col or not rate_col:
            print(f"[SKIP] {path}: missing recognizable date or unemployment rate column.")
            continue

        norm = pd.DataFrame()
        norm["date"] = parse_dates_flexible(df[date_col])
        norm["region"] = df[region_col].str.strip() if region_col else "Unspecified"
        norm["rate"] = pd.to_numeric(
            df[rate_col].str.replace(",", "", regex=False).str.rstrip("%"),
            errors="coerce",
        )
        if area_col:
            raw_area = df[area_col].str.strip()
            mapped = raw_area.str.lower().map({"rural": "Rural", "urban": "Urban"}).fillna(raw_area)
            area_normalized += int((raw_area != mapped).sum())
            norm["area"] = mapped.replace("", np.nan)
        else:
            norm["area"] = np.nan

        if emp_col:
            norm["employed"] = pd.to_numeric(df[emp_col].str.replace(",", "", regex=False), errors="coerce")
        else:
            norm["employed"] = np.nan

        if lpr_col:
            norm["lpr"] = pd.to_numeric(
                df[lpr_col].str.replace(",", "", regex=False).str.rstrip("%"),
                errors="coerce",
            )
        else:
            norm["lpr"] = np.nan

        norm["source_file"] = path.name

        valid_mask = (
            norm["date"].notna()
            & norm["rate"].notna()
            & (norm["rate"] >= 0)
            & (norm["rate"] <= 100)
            & (norm["region"] != "")
        )
        invalid_dropped += int((~valid_mask).sum())
        frames.append(norm[valid_mask].copy())

    if not frames:
        raise SystemExit("No valid rows remained after cleaning. Check input CSV columns.")

    combined = pd.concat(frames, ignore_index=True)

    # Step 6: Remove duplicates on (date, region, area, rate)
    before_dedup = len(combined)
    combined = combined.drop_duplicates(subset=["date", "region", "area", "rate"]).copy()
    dedup_dropped = before_dedup - len(combined)

    combined["month"] = combined["date"].dt.to_period("M").astype(str)
    combined["period"] = np.where(combined["date"] < LOCKDOWN_CUTOFF, "pre_lockdown", "post_lockdown")
    combined = combined.sort_values(["date", "region"]).reset_index(drop=True)

    cleaning_log.extend(
        [
            {"step": 1, "action": "Trim column header spaces", "affected": headers_trimmed},
            {"step": 2, "action": "Trim string cell values", "affected": cells_trimmed},
            {"step": 3, "action": "Drop completely blank rows", "affected": blanks_dropped},
            {"step": 4, "action": "Standardize dates & drop invalid rows", "affected": invalid_dropped},
            {"step": 5, "action": "Normalize Rural/Urban labels", "affected": area_normalized},
            {"step": 6, "action": "Drop duplicate records", "affected": dedup_dropped},
        ]
    )
    print(f"\nCleaning summary: {raw_total} raw rows -> {len(combined)} clean rows retained.")
    for item in cleaning_log:
        print(f"  Step {item['step']}: {item['action']} (affected={item['affected']})")
    return combined, cleaning_log


def implied_weighted_rate(df: pd.DataFrame) -> Optional[float]:
    valid = df[df["employed"].notna() & (df["employed"] > 0) & (df["rate"] < 100)]
    if valid.empty:
        return None
    lf = valid["employed"] / (1.0 - valid["rate"] / 100.0)
    unemployed = lf - valid["employed"]
    return round(float((unemployed.sum() / lf.sum()) * 100.0), 2) if lf.sum() > 0 else None


def save_charts(df: pd.DataFrame) -> Dict[str, str]:
    OUTPUT_FIG_DIR.mkdir(parents=True, exist_ok=True)
    plt.rcParams.update({"figure.dpi": 150, "axes.grid": True, "grid.alpha": 0.25})
    saved: Dict[str, str] = {}

    # 1. National monthly trend
    monthly = df.groupby("month").agg(
        simple_mean=("rate", "mean"),
        median=("rate", "median"),
    ).reset_index()
    monthly["month_dt"] = pd.to_datetime(monthly["month"] + "-01")
    w_series = df.groupby("month").apply(implied_weighted_rate, include_groups=False)
    monthly["weighted_mean"] = monthly["month"].map(w_series)

    fig, ax = plt.subplots(figsize=(10, 5))
    ax.plot(monthly["month_dt"], monthly["simple_mean"], marker="o", color="#1D4ED8", linewidth=2.2, label="Simple State Mean (%)")
    if monthly["weighted_mean"].notna().any():
        ax.plot(monthly["month_dt"], monthly["weighted_mean"], linestyle="--", color="#0F172A", linewidth=1.8, label="Implied LF-Weighted Mean (%)")
    ax.axvline(LOCKDOWN_CUTOFF, color="#BE123C", linestyle="--", linewidth=1.4, label="25 Mar 2020 Cutoff")
    ax.set_title("India Monthly Unemployment Rate (%) — Simple Mean Across States")
    ax.set_ylabel("Unemployment Rate (%)")
    ax.set_xlabel("Month")
    ax.legend(frameon=False)
    fig.text(
        0.01,
        0.01,
        "Note: A simple unweighted mean across states is NOT the official labour-force-weighted national rate.",
        fontsize=8,
        color="#475569",
    )
    plt.tight_layout(rect=[0, 0.03, 1, 1])
    p1 = OUTPUT_FIG_DIR / "01_national_trend.png"
    fig.savefig(p1)
    plt.close(fig)
    saved["national_trend"] = str(p1)

    # 2. Pre vs Post lockdown (25 Mar 2020)
    pre = df[df["period"] == "pre_lockdown"]["rate"]
    post = df[df["period"] == "post_lockdown"]["rate"]
    labels, means, meds, colors = [], [], [], []
    if not pre.empty:
        labels.append(f"Pre-lockdown\n(n={len(pre)})")
        means.append(pre.mean())
        meds.append(pre.median())
        colors.append("#0F766E")
    if not post.empty:
        labels.append(f"Post-lockdown\n(n={len(post)})")
        means.append(post.mean())
        meds.append(post.median())
        colors.append("#BE123C")

    x = np.arange(len(labels))
    fig, ax = plt.subplots(figsize=(7.5, 4.8))
    ax.bar(x - 0.18, means, width=0.34, color=colors, label="Simple Mean (%)")
    ax.bar(x + 0.18, meds, width=0.34, color="#64748B", label="Median (%)")
    ax.set_xticks(x)
    ax.set_xticklabels(labels)
    ax.set_ylabel("Unemployment Rate (%)")
    ax.set_title("Pre vs Post Lockdown Unemployment Comparison (Cutoff: 25 Mar 2020)")
    ax.legend(frameon=False)
    plt.tight_layout()
    p2 = OUTPUT_FIG_DIR / "02_pre_post_lockdown.png"
    fig.savefig(p2)
    plt.close(fig)
    saved["pre_post_lockdown"] = str(p2)

    # 3. State breakdown (top 20 or all)
    state_mean = df.groupby("region")["rate"].mean().sort_values(ascending=True)
    fig, ax = plt.subplots(figsize=(9.5, max(5, len(state_mean) * 0.28)))
    ax.barh(state_mean.index, state_mean.values, color="#1D4ED8")
    ax.set_xlabel("Mean Unemployment Rate (%)")
    ax.set_title("Mean Unemployment Rate by State / Region")
    plt.tight_layout()
    p3 = OUTPUT_FIG_DIR / "03_state_breakdown.png"
    fig.savefig(p3)
    plt.close(fig)
    saved["state_breakdown"] = str(p3)

    # 4. Rural vs Urban breakdown (if available)
    if df["area"].notna().any():
        area_period = df.dropna(subset=["area"]).groupby(["area", "period"])["rate"].mean().unstack()
        fig, ax = plt.subplots(figsize=(7.5, 4.8))
        area_period.plot(kind="bar", ax=ax, color=["#BE123C", "#0F766E"])
        ax.set_ylabel("Mean Unemployment Rate (%)")
        ax.set_xlabel("Area")
        ax.set_title("Rural vs Urban Unemployment Rate (Pre vs Post 25 Mar 2020)")
        ax.tick_params(axis="x", rotation=0)
        plt.tight_layout()
        p4 = OUTPUT_FIG_DIR / "04_rural_urban_comparison.png"
        fig.savefig(p4)
        plt.close(fig)
        saved["rural_urban"] = str(p4)

    # 5. Seasonality chart ONLY if >= 2 full years
    span_days = int((df["date"].max() - df["date"].min()).days)
    n_months = int(df["month"].nunique())
    if span_days >= 730 and n_months >= 24:
        season = df.groupby(df["date"].dt.month)["rate"].mean()
        fig, ax = plt.subplots(figsize=(8.5, 4.5))
        ax.bar(season.index, season.values, color="#334155")
        ax.set_xticks(range(1, 13))
        ax.set_xlabel("Calendar Month")
        ax.set_ylabel("Average Unemployment Rate (%)")
        ax.set_title("Exploratory Calendar-Month Averages (>= 2 Full Years)")
        plt.tight_layout()
        p5 = OUTPUT_FIG_DIR / "05_seasonality.png"
        fig.savefig(p5)
        plt.close(fig)
        saved["seasonality"] = str(p5)

    return saved


def build_summary_and_insights(df: pd.DataFrame, cleaning_log: List[Dict], saved_charts: Dict[str, str]) -> Dict:
    span_days = int((df["date"].max() - df["date"].min()).days)
    n_months = int(df["month"].nunique())
    season_ok = span_days >= 730 and n_months >= 24

    pre = df[df["period"] == "pre_lockdown"]["rate"]
    post = df[df["period"] == "post_lockdown"]["rate"]
    pre_mean = round(float(pre.mean()), 2) if not pre.empty else None
    post_mean = round(float(post.mean()), 2) if not post.empty else None
    delta_pp = round(post_mean - pre_mean, 2) if (pre_mean is not None and post_mean is not None) else None

    monthly = df.groupby("month")["rate"].mean()
    peak_month = str(monthly.idxmax())
    peak_month_val = round(float(monthly.max()), 2)

    peak_row = df.loc[df["rate"].idxmax()]
    state_means = df.groupby("region")["rate"].mean().sort_values(ascending=False)

    insights = []
    if delta_pp is not None:
        direction = "higher" if delta_pp >= 0 else "lower"
        insights.append(
            f"Pre vs Post 25 Mar 2020: simple mean rate was {abs(delta_pp):.2f} pp {direction} post-cutoff "
            f"({post_mean:.2f}%, n={len(post)}) vs pre-cutoff ({pre_mean:.2f}%, n={len(pre)}). "
            "Observational shift only; does not establish sole causation."
        )
    insights.append(
        f"Peak concentration: highest monthly simple mean occurred in {peak_month} ({peak_month_val:.2f}%); "
        f"single highest observation was {peak_row['rate']:.2f}% in {peak_row['region']} on {peak_row['date'].strftime('%Y-%m-%d')}."
    )
    if len(state_means) >= 2:
        spread = round(float(state_means.iloc[0] - state_means.iloc[-1]), 2)
        insights.append(
            f"Regional disparity: mean rates ranged from {state_means.iloc[-1]:.2f}% ({state_means.index[-1]}) "
            f"to {state_means.iloc[0]:.2f}% ({state_means.index[0]}), a {spread:.2f} pp spread."
        )
    if df["area"].notna().any():
        area_means = df.dropna(subset=["area"]).groupby("area")["rate"].mean()
        if "Urban" in area_means and "Rural" in area_means:
            diff = round(float(area_means["Urban"] - area_means["Rural"]), 2)
            insights.append(
                f"Rural vs Urban gap: Urban averaged {area_means['Urban']:.2f}% vs Rural {area_means['Rural']:.2f}% "
                f"({diff:+.2f} pp). Aggregate averages reflect differing state compositions."
            )
    if season_ok:
        insights.append(
            f"Seasonality horizon: dataset covers {span_days} days ({n_months} months), meeting the >=2-year check "
            "for exploratory monthly averaging."
        )
    else:
        insights.append(
            f"Seasonality cannot be determined: dataset spans {span_days} days ({n_months} months), below the "
            "two-full-year threshold (730 days / 24 months)."
        )

    return {
        "rows_cleaned": int(len(df)),
        "date_min": df["date"].min().strftime("%Y-%m-%d"),
        "date_max": df["date"].max().strftime("%Y-%m-%d"),
        "calendar_days": span_days,
        "distinct_months": n_months,
        "averaging_note": "Simple mean across states is NOT the official labour-force-weighted national unemployment rate.",
        "national_simple_mean_pct": round(float(df["rate"].mean()), 2),
        "national_implied_weighted_mean_pct": implied_weighted_rate(df),
        "national_median_pct": round(float(df["rate"].median()), 2),
        "pre_lockdown_mean_pct": pre_mean,
        "post_lockdown_mean_pct": post_mean,
        "delta_pp": delta_pp,
        "seasonality_eligible": season_ok,
        "cleaning_log": cleaning_log,
        "saved_charts": saved_charts,
        "policy_insights": insights,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Inspect, clean, and analyse India unemployment CSV files.")
    parser.add_argument("csv_files", nargs="+", type=Path, help="Path(s) to raw India unemployment CSV file(s)")
    parser.add_argument("--inspect-only", action="store_true", help="Stop after printing file inspection reports")
    parser.add_argument("--yes", action="store_true", help="Skip interactive OK confirmation prompt")
    args = parser.parse_args()

    missing = [p for p in args.csv_files if not p.exists()]
    if missing:
        raise SystemExit(f"File(s) not found: {', '.join(str(m) for m in missing)}")

    for path in args.csv_files:
        print_inspection(inspect_csv(path))

    if args.inspect_only:
        print("Stopped after inspection (--inspect-only).")
        return

    if not args.yes:
        reply = input("Proceed with cleaning, chart generation, and analysis? [y/N]: ").strip().lower()
        if reply not in {"y", "yes", "ok"}:
            print("Analysis cancelled. Waiting for user OK.")
            sys.exit(0)

    cleaned_df, cleaning_log = clean_files(args.csv_files)

    PROCESSED_DIR.mkdir(parents=True, exist_ok=True)
    cleaned_csv_path = PROCESSED_DIR / "cleaned_unemployment.csv"
    cleaned_df.to_csv(cleaned_csv_path, index=False)

    saved_charts = save_charts(cleaned_df)
    summary = build_summary_and_insights(cleaned_df, cleaning_log, saved_charts)

    SUMMARY_PATH.parent.mkdir(parents=True, exist_ok=True)
    SUMMARY_PATH.write_text(json.dumps(summary, indent=2), encoding="utf-8")

    print("\nPolicy-Relevant Insights (actual run numbers only):")
    for idx, text in enumerate(summary["policy_insights"], start=1):
        print(f"  {idx}. {text}")

    print(f"\nSaved cleaned CSV: {cleaned_csv_path}")
    print(f"Saved JSON summary: {SUMMARY_PATH}")
    print("Saved charts:")
    for key, val in saved_charts.items():
        print(f"  - {key}: {val}")


if __name__ == "__main__":
    main()
