"""Feature engineering utilities for processed India unemployment data."""

import pandas as pd


def build_features(df: pd.DataFrame) -> pd.DataFrame:
    out = df.copy()
    out["date"] = pd.to_datetime(out["date"], errors="coerce")
    out["year"] = out["date"].dt.year
    out["month_num"] = out["date"].dt.month
    out["is_post_lockdown"] = (out["date"] >= pd.Timestamp("2020-03-25")).astype(int)
    if "area" in out.columns:
        out["area"] = out["area"].fillna("Unknown")
    else:
        out["area"] = "Unknown"
    return out.dropna(subset=["rate", "year", "month_num"])
