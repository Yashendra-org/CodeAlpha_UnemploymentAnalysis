# India Unemployment Analysis — Full-Stack Project

Full-stack unemployment inspection, cleaning, and policy analysis project combining:

1. **Interactive Web Application** (`src/` + `server.ts` + `api/`) — React 19 + TypeScript + Express API. Inspect raw CSVs first, enforce user sign-in for dataset uploads, approve cleaning before analysis runs, explore charts, export PNG/CSV/JSON, and browse the Python/Django/ML scaffold.
2. **Standalone Python Analysis (`main.py`)** — Two-stage CLI pipeline that inspects raw CSV files (preserving stray spaces in headers and cell values), waits for explicit confirmation, cleans data with an audit log, saves charts to `reports/figures/`, and prints strictly data-bound policy insights.
3. **Django REST Backend Scaffold** (`manage.py`, `backend/`, `analysis_app/`) — Modular Django + DRF backend for hosting the same sign-in-gated dataset API in Python deployments.
4. **Machine Learning Pipeline Scaffold** (`data/`, `notebooks/`, `ml_src/`, `models/`, `config.yaml`, `Makefile`).

## Frontend Preview & Walkthrough

![Frontend Preview](reports/figures/frontend-preview.png)

- **Complete Website Walkthrough Video:** [`reports/figures/website-walkthrough.webm`](reports/figures/website-walkthrough.webm)

## Note on Source Data

No CSV files were attached when this repository was generated. Because every figure and insight must come only from actual runs, no fabricated dataset or placeholder results are committed. Place your India unemployment CSV file(s) under `data/raw/` (or upload them through the signed-in web UI).

## Web App & Vercel Deployment Quickstart

```bash
npm install
npm run lint
npm test
npm run build   # Builds Vite client (dist/) + esbuild API bundle (api/_server.mjs)
npm run dev     # Starts local Express + Vite dev server on port 3000
```

### Vercel Full-Stack Configuration
- `vercel.json` builds with `npm run build`, serves static assets from `dist/`, and routes `/api/*` requests to `api/index.mjs` (which re-exports the `esbuild`-bundled Express app `api/_server.mjs`).
- `server/authStore.ts` automatically uses `/tmp/india-labour-observatory-data` when `VERCEL` is set in the environment.

## Standard Quickstart (Python Analysis)

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

# Step 1: Inspect only (shows columns, types, date range, missing values, duplicates, stray spaces)
python main.py --inspect-only data/raw/Unemployment_in_India.csv

# Step 2: Run full inspection -> interactive OK gate -> clean -> charts -> summary
python main.py data/raw/Unemployment_in_India.csv
```

## Django Backend Quickstart

```bash
python manage.py migrate
python manage.py createsuperuser
python manage.py runserver
```

## Methodology

- **Averaging disclaimer:** A simple unweighted mean across states is **not** the official labour-force-weighted national unemployment rate. When `Estimated Employed` is available, an implied labour-force-weighted rate is calculated alongside the simple mean.
- **Lockdown cutoff:** `2020-03-25` (pre-lockdown `< 2020-03-25`, post-lockdown `>= 2020-03-25`).
- **Seasonality gate:** Checked only when the cleaned series spans at least two full years (`>= 730` calendar days and `>= 24` distinct months); otherwise reported as indeterminable.
- **Policy insights:** Strictly tied to actual run outputs without claiming causation beyond what the data shows.

## Key Folder Layout

- `src/` — React 19 + TypeScript + Recharts frontend
- `server.ts`, `server/`, `api/` — Express API server & Vercel serverless entrypoint (`api/index.mjs`, `api/_server.mjs`)
- `main.py` — Standalone inspection, cleaning, charting, and reporting pipeline
- `manage.py`, `backend/`, `analysis_app/`, `templates/`, `static/`, `media/`, `build.sh` — Python Django + DRF backend
- `data/` (`raw/`, `interim/`, `processed/`) — Data lifecycle directories
- `ml_src/`, `notebooks/`, `models/`, `config.yaml`, `Makefile` — ML pipeline structure
- `reports/figures/` — Exported analysis charts, `frontend-preview.png`, and `website-walkthrough.webm`
- `tests/` — TypeScript (`tests/analyzer.test.ts`) and Python (`tests/test_pipeline.py`) unit tests
- `docs/ARCHITECTURE.md`, `config/`, `public/`, `scripts/` — Technical docs, configs, static assets, and helper scripts
- `Dockerfile`, `docker-compose.yml`, `vercel.json`, `.github/` (`workflows/ci.yml`, `ISSUE_TEMPLATE/`) — Container, Vercel, and CI/CD setup