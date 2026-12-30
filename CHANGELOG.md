# Changelog

All notable changes to the India Unemployment Analysis project are documented here.

## [1.0.0] - 2026-12-31

### Added
- Raw CSV inspection workflow preserving stray whitespace in headers and cell values.
- Explicit user approval gate before cleaning, charting, or policy insights execute.
- Sign-in-gated dataset upload and management across both Express and Django REST backends.
- Interactive national trend, pre/post 25 March 2020 cutoff comparison, state breakdown, rural/urban breakdown, and two-full-year seasonality check.
- Standalone `main.py`, `requirements.txt`, Django scaffold, ML pipeline directories, Dockerfile, docker-compose, Makefile, CI workflow, docs, and tests.
