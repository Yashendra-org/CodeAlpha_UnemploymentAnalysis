# Contributing Guidelines

Thank you for contributing to the India Unemployment Analysis project.

## Workflow
1. Fork the repository and create a feature branch (`git checkout -b feature/your-change`).
2. Keep raw source files inside `data/raw/` untouched—never commit modified raw CSVs.
3. Run tests before opening a pull request:
   - Python: `pytest`
   - Frontend: `npm run lint && npm run build`
4. Ensure every quantitative insight in PRs or docs cites actual run outputs and states non-causal boundaries.

## Code Standards
- Python: PEP 8, type hints for new functions, docstrings for pipeline modules.
- TypeScript / React: Strict typing, modular components, tabular numerals for quantitative views.
