import fs from 'fs';
import path from 'path';
import type { RepoFileEntry } from '../src/types/analysis.ts';

const ROOT_DIR = path.resolve(process.cwd());

const EXCLUDED_TOP_LEVEL = new Set([
  'node_modules',
  'dist',
  '.git',
  '.data',
  'bun.lock',
  'package-lock.json',
  'server.ts',
  'server',
  'src',
  'index.html',
  'metadata.json',
  'package.json',
  'tsconfig.json',
  'vite.config.ts',
]);

const EXCLUDED_EXTENSIONS = new Set(['.pyc', '.pyo', '.sqlite3', '.env']);

function categorizePath(relPath: string): RepoFileEntry['category'] {
  if (
    relPath === 'main.py' ||
    relPath === 'requirements.txt' ||
    relPath === 'pyproject.toml' ||
    relPath.startsWith('reports/')
  ) {
    return 'Python Analysis';
  }
  if (
    relPath === 'manage.py' ||
    relPath === 'build.sh' ||
    relPath.startsWith('backend/') ||
    relPath.startsWith('analysis_app/') ||
    relPath.startsWith('templates/') ||
    relPath.startsWith('static/') ||
    relPath.startsWith('media/')
  ) {
    return 'Django Backend';
  }
  if (
    relPath === 'config.yaml' ||
    relPath === 'Makefile' ||
    relPath.startsWith('data/') ||
    relPath.startsWith('notebooks/') ||
    relPath.startsWith('ml_src/') ||
    relPath.startsWith('models/')
  ) {
    return 'ML Pipeline';
  }
  if (
    relPath.startsWith('tests/') ||
    relPath.startsWith('docs/') ||
    relPath.startsWith('scripts/') ||
    relPath.startsWith('config/')
  ) {
    return 'Docs & Tests';
  }
  return 'Root & DevOps';
}

function isAllowedRelativePath(relPath: string): boolean {
  if (!relPath || relPath.includes('..') || path.isAbsolute(relPath)) return false;
  const normalized = relPath.replace(/\\/g, '/');
  if (normalized === '.env' || normalized.endsWith('/.env')) return false;
  const parts = normalized.split('/');
  if (EXCLUDED_TOP_LEVEL.has(parts[0])) return false;
  if (parts.some((p) => p === '__pycache__' || p === 'node_modules' || p === '.git')) return false;
  const ext = path.extname(normalized).toLowerCase();
  if (EXCLUDED_EXTENSIONS.has(ext)) return false;
  return true;
}

function walkDir(dir: string, results: RepoFileEntry[]): void {
  if (!fs.existsSync(dir)) return;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const abs = path.join(dir, entry.name);
    const rel = path.relative(ROOT_DIR, abs).replace(/\\/g, '/');
    if (!isAllowedRelativePath(rel)) continue;
    if (entry.isDirectory()) {
      walkDir(abs, results);
    } else if (entry.isFile()) {
      const stat = fs.statSync(abs);
      if (stat.size <= 512_000) {
        results.push({
          path: rel,
          category: categorizePath(rel),
          sizeBytes: stat.size,
        });
      }
    }
  }
}

export function listRepoFiles(): RepoFileEntry[] {
  const results: RepoFileEntry[] = [];
  walkDir(ROOT_DIR, results);
  return results.sort((a, b) => a.category.localeCompare(b.category) || a.path.localeCompare(b.path));
}

export function readRepoFile(relPath: string): { path: string; content: string; category: RepoFileEntry['category'] } | null {
  if (!isAllowedRelativePath(relPath)) return null;
  const resolved = path.resolve(ROOT_DIR, relPath);
  if (!resolved.startsWith(ROOT_DIR + path.sep)) return null;
  if (!fs.existsSync(resolved)) return null;
  const stat = fs.statSync(resolved);
  if (!stat.isFile() || stat.size > 512_000) return null;
  return {
    path: relPath.replace(/\\/g, '/'),
    content: fs.readFileSync(resolved, 'utf8'),
    category: categorizePath(relPath.replace(/\\/g, '/')),
  };
}
