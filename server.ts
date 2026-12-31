import crypto from 'crypto';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  generateCleanedCsv,
  inspectRawFile,
  parseCsvRaw,
  runFullAnalysis,
  type ParsedRawFile,
} from './server/analyzer.ts';
import {
  deleteDataset,
  getDataset,
  listDatasets,
  loginUser,
  registerUser,
  saveDataset,
  toDatasetSummary,
  verifySessionToken,
  type StoredDatasetRecord,
} from './server/authStore.ts';
import { listRepoFiles, readRepoFile } from './server/repoCatalog.ts';
import type { AuthUser } from './src/types/analysis.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface AuthedRequest extends Request {
  user?: AuthUser;
}

const app = express();
const PORT = Number(process.env.PORT ?? 3000);

app.set('trust proxy', 1);
app.use(express.json({ limit: '10mb' }));

// Reject non-CSV and oversized uploads strictly in memory
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024, // 10 MB per file
    files: 5,
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ext !== '.csv') {
      cb(new Error('Only .csv files are accepted.'));
      return;
    }
    cb(null, true);
  },
});

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in to continue.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const user = verifySessionToken(token);
  if (!user) {
    res.status(401).json({ error: 'Your session has expired or is invalid. Please sign in again.' });
    return;
  }
  req.user = user;
  next();
}

// --- Health endpoint ---
app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

// --- Auth routes ---
app.post('/api/auth/register', (req, res) => {
  try {
    const name = typeof req.body?.name === 'string' ? req.body.name : '';
    const email = typeof req.body?.email === 'string' ? req.body.email : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const result = registerUser(name, email, password);
    res.status(201).json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to create account.' });
  }
});

app.post('/api/auth/login', (req, res) => {
  try {
    const email = typeof req.body?.email === 'string' ? req.body.email : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const result = loginUser(email, password);
    res.json(result);
  } catch (err) {
    res.status(401).json({ error: err instanceof Error ? err.message : 'Invalid credentials.' });
  }
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
  res.json({ user: req.user });
});

// --- Dataset routes (public read, strict sign-in required for upload/approve/delete) ---
app.get('/api/datasets', (_req, res) => {
  res.json({ datasets: listDatasets() });
});

app.get('/api/datasets/:id', (req, res) => {
  const rec = getDataset(req.params.id);
  if (!rec) {
    res.status(404).json({ error: 'Dataset not found.' });
    return;
  }
  res.json({ dataset: toDatasetSummary(rec) });
});

app.post(
  '/api/datasets',
  requireAuth,
  (req: AuthedRequest, res: Response, next: NextFunction) => {
    upload.array('files', 5)(req, res, (err) => {
      if (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'File upload failed.' });
        return;
      }
      next();
    });
  },
  (req: AuthedRequest, res: Response) => {
    try {
      const files = (req.files as Express.Multer.File[] | undefined) ?? [];
      if (files.length === 0) {
        res.status(400).json({ error: 'Please select at least one CSV file to upload.' });
        return;
      }

      const rawName = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      const defaultName =
        files.length === 1
          ? path.basename(files[0].originalname, path.extname(files[0].originalname))
          : `India Unemployment Batch (${files.length} files)`;
      const datasetName = (rawName || defaultName).slice(0, 120);

      const parsedFiles: ParsedRawFile[] = files.map((file) => {
        const safeFileName = path.basename(file.originalname).replace(/[^\w.\-\s()]/g, '_').slice(0, 120);
        const text = file.buffer.toString('utf8');
        return parseCsvRaw(safeFileName, text, file.size);
      });

      const inspections = parsedFiles.map((pf) => inspectRawFile(pf));
      const totalRowsRaw = parsedFiles.reduce((sum, pf) => sum + pf.rows.length, 0);

      if (totalRowsRaw === 0) {
        res.status(400).json({ error: 'The uploaded CSV file(s) contain no data rows.' });
        return;
      }

      const user = req.user as AuthUser;
      const record: StoredDatasetRecord = {
        id: crypto.randomUUID(),
        name: datasetName,
        ownerId: user.id,
        ownerName: user.name,
        uploadedAt: new Date().toISOString(),
        approvedAt: null,
        // Always pause in awaiting_approval so user verifies inspection before analysis runs
        status: 'awaiting_approval',
        fileCount: parsedFiles.length,
        totalRowsRaw,
        fileNames: parsedFiles.map((f) => f.fileName),
        inspections,
        analysis: null,
        rawFiles: parsedFiles,
      };

      saveDataset(record);
      res.status(201).json({ dataset: toDatasetSummary(record) });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Could not inspect uploaded CSV files.' });
    }
  },
);

app.post('/api/datasets/:id/approve', requireAuth, (req: AuthedRequest, res: Response) => {
  const user = req.user as AuthUser;
  const rec = getDataset(req.params.id);
  if (!rec) {
    res.status(404).json({ error: 'Dataset not found.' });
    return;
  }
  if (rec.ownerId !== user.id) {
    res.status(403).json({ error: 'Only the user who uploaded this dataset can approve and analyze it.' });
    return;
  }

  try {
    const analysis = runFullAnalysis(rec.rawFiles);
    rec.analysis = analysis;
    rec.status = 'analyzed';
    rec.approvedAt = new Date().toISOString();
    saveDataset(rec);
    res.json({ dataset: toDatasetSummary(rec) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Analysis failed on this dataset.' });
  }
});

app.get('/api/datasets/:id/cleaned.csv', (req, res) => {
  const rec = getDataset(req.params.id);
  if (!rec || rec.status !== 'analyzed') {
    res.status(404).json({ error: 'Cleaned dataset is only available after inspection approval and analysis.' });
    return;
  }
  try {
    const csv = generateCleanedCsv(rec.rawFiles);
    const safeName = rec.name.replace(/[^\w\-]/g, '_').slice(0, 60) || 'india_unemployment';
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}_cleaned.csv"`);
    res.send(csv);
  } catch {
    res.status(500).json({ error: 'Could not export cleaned CSV.' });
  }
});

app.delete('/api/datasets/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const user = req.user as AuthUser;
  const rec = getDataset(req.params.id);
  if (!rec) {
    res.status(404).json({ error: 'Dataset not found.' });
    return;
  }
  if (rec.ownerId !== user.id) {
    res.status(403).json({ error: 'Only the dataset owner can delete this dataset.' });
    return;
  }
  deleteDataset(rec.id);
  res.json({ deleted: true, id: rec.id });
});

// --- Project Files (Python / Django / ML scaffold explorer) ---
app.get('/api/repo/files', (_req, res) => {
  res.json({ files: listRepoFiles() });
});

app.get('/api/repo/file', (req, res) => {
  const relPath = typeof req.query.path === 'string' ? req.query.path : '';
  const file = readRepoFile(relPath);
  if (!file) {
    res.status(404).json({ error: 'Requested file is not available.' });
    return;
  }
  res.json(file);
});

async function startServer(): Promise<void> {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`India Labour Observatory server running on port ${PORT}`);
  });
}

if (!process.env.VERCEL) {
  startServer();
}

export default app;