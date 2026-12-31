"""Unit tests verifying raw whitespace detection and date/seasonality gates in main.py."""

from pathlib import Path
import main


def test_inspect_detects_stray_spaces_and_short_horizon(tmp_path: Path) -> None:
    sample = tmp_path / "sample.csv"
    sample.write_text(
        "Region, Date, Estimated Unemployment Rate (%)\n"
        "Assam, 31-05-2019, 4.2\n"
        "Assam, 31-05-2019, 4.2\n"
        "Assam, 30-06-2019, 5.1\n",
        encoding="utf-8",
    )
    report = main.inspect_csv(sample)
    assert report["rows"] == 3
    assert report["duplicate_rows_raw"] == 1
    assert len(report["stray_header_columns"]) >= 1
    assert report["total_stray_cells"] >= 1
    assert report["spans_two_full_years"] is False
