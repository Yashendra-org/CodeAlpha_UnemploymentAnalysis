#!/usr/bin/env bash
set -euo pipefail

echo "Checking for raw CSV files in data/raw/..."
ls -lh data/raw/*.csv 2>/dev/null || echo "No CSV files found in data/raw/. Add your India unemployment CSV(s) there."
