import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { AnalysisResult, AuthUser, DatasetSummary, FileInspectionReport } from '../src/types/analysis.ts';
import { inspectRawFile, parseCsvRaw, runFullAnalysis, type ParsedRawFile } from './analyzer.ts';
const DEFAULT_DATASET_ID = '00000000-0000-4000-8000-000000000001';
let defaultSeeded = false;

interface StoredUser extends AuthUser {
  passwordHash: string;
  passwordSalt: string;
}

export interface StoredDatasetRecord {
  id: string;
  name: string;
  ownerId: string;
  ownerName: string;
  uploadedAt: string;
  approvedAt: string | null;
  status: 'awaiting_approval' | 'analyzed';
  fileCount: number;
  totalRowsRaw: number;
  fileNames: string[];
  inspections: FileInspectionReport[];
  analysis: AnalysisResult | null;
  rawFiles: ParsedRawFile[];
}

const DATA_DIR = process.env.VERCEL
  ? path.join('/tmp', 'india-labour-observatory-data')
  : path.resolve(process.cwd(), '.data');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const DATASETS_DIR = path.join(DATA_DIR, 'datasets');

// Session signing secret from env with CSPRNG in-memory fallback
const SESSION_SECRET = process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
  ? process.env.SESSION_SECRET
  : crypto.randomBytes(32).toString('hex');

const TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

function ensureDirs(): void {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DATASETS_DIR)) fs.mkdirSync(DATASETS_DIR, { recursive: true });
}

function readUsers(): StoredUser[] {
  ensureDirs();
  if (!fs.existsSync(USERS_FILE)) return [];
  try {
    const raw = fs.readFileSync(USERS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeUsers(users: StoredUser[]): void {
  ensureDirs();
  fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2), 'utf8');
}

export function hashPassword(password: string, salt?: string): { hash: string; salt: string } {
  const s = salt ?? crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, s, 64).toString('hex');
  return { hash: derived, salt: s };
}

export function verifyPassword(password: string, expectedHash: string, salt: string): boolean {
  const { hash } = hashPassword(password, salt);
  const a = Buffer.from(hash, 'hex');
  const b = Buffer.from(expectedHash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function createSessionToken(user: AuthUser): string {
  const payload = {
    sub: user.id,
    email: user.email,
    name: user.name,
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): AuthUser | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!payload || typeof payload.sub !== 'string' || typeof payload.exp !== 'number') return null;
    if (Date.now() > payload.exp) return null;
    const users = readUsers();
    const user = users.find((u) => u.id === payload.sub);
    if (!user) return null;
    return { id: user.id, name: user.name, email: user.email, createdAt: user.createdAt };
  } catch {
    return null;
  }
}

export function registerUser(name: string, email: string, password: string): { user: AuthUser; token: string } {
  const cleanName = name.trim();
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanName || cleanName.length < 2) {
    throw new Error('Please enter a name with at least 2 characters.');
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error('Please enter a valid email address.');
  }
  if (password.length < 8) {
    throw new Error('Password must be at least 8 characters.');
  }

  const users = readUsers();
  if (users.some((u) => u.email === cleanEmail)) {
    throw new Error('An account with that email already exists. Please sign in.');
  }

  const { hash, salt } = hashPassword(password);
  const stored: StoredUser = {
    id: crypto.randomUUID(),
    name: cleanName.slice(0, 80),
    email: cleanEmail,
    passwordHash: hash,
    passwordSalt: salt,
    createdAt: new Date().toISOString(),
  };
  users.push(stored);
  writeUsers(users);

  const user: AuthUser = { id: stored.id, name: stored.name, email: stored.email, createdAt: stored.createdAt };
  return { user, token: createSessionToken(user) };
}

export function loginUser(email: string, password: string): { user: AuthUser; token: string } {
  const cleanEmail = email.trim().toLowerCase();
  const users = readUsers();
  const found = users.find((u) => u.email === cleanEmail);
  if (!found || !verifyPassword(password, found.passwordHash, found.passwordSalt)) {
    throw new Error('Invalid email or password.');
  }
  const user: AuthUser = { id: found.id, name: found.name, email: found.email, createdAt: found.createdAt };
  return { user, token: createSessionToken(user) };
}

// Strict safe ID check & path confinement for dataset JSON files
function datasetFilePath(id: string): string {
  if (!/^[a-f0-9-]{36}$/i.test(id)) {
    throw new Error('Invalid dataset identifier.');
  }
  ensureDirs();
  const resolved = path.resolve(DATASETS_DIR, `${id}.json`);
  if (!resolved.startsWith(DATASETS_DIR + path.sep)) {
    throw new Error('Invalid dataset path.');
  }
  return resolved;
}

export function toDatasetSummary(rec: StoredDatasetRecord): DatasetSummary {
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
    analysis: rec.analysis,
  };
}

export function saveDataset(rec: StoredDatasetRecord): void {
  const fp = datasetFilePath(rec.id);
  fs.writeFileSync(fp, JSON.stringify(rec), 'utf8');
}

function ensureDefaultDataset(): void {
  if (defaultSeeded) return;
  defaultSeeded = true;
  ensureDirs();
  const existing = fs.readdirSync(DATASETS_DIR).filter((f) => f.endsWith('.json'));
  if (existing.length > 0) return;

  const defaultCsvPath = path.resolve(process.cwd(), 'data', 'raw', 'macro_indicators.csv');
  if (!fs.existsSync(defaultCsvPath)) return;

  try {
    const text = fs.readFileSync(defaultCsvPath, 'utf8');
    const parsed = parseCsvRaw('macro_indicators.csv', text, Buffer.byteLength(text, 'utf8'));
    const inspection = inspectRawFile(parsed);
    const analysis = runFullAnalysis([parsed]);
    const now = new Date().toISOString();
    const record: StoredDatasetRecord = {
      id: DEFAULT_DATASET_ID,
      name: 'Macro Indicators (Default Dataset)',
      ownerId: 'public-workspace',
      ownerName: 'Default Dataset',
      uploadedAt: now,
      approvedAt: now,
      status: 'analyzed',
      fileCount: 1,
      totalRowsRaw: parsed.rows.length,
      fileNames: ['macro_indicators.csv'],
      inspections: [inspection],
      analysis,
      rawFiles: [parsed],
    };
    saveDataset(record);
  } catch {
    // ignore if default seed fails
  }
}

export function getDataset(id: string): StoredDatasetRecord | null {
  try {
    const fp = datasetFilePath(id);
    if (!fs.existsSync(fp)) return null;
    const raw = fs.readFileSync(fp, 'utf8');
    return JSON.parse(raw) as StoredDatasetRecord;
  } catch {
    return null;
  }
}

export function deleteDataset(id: string): boolean {
  try {
    const fp = datasetFilePath(id);
    if (!fs.existsSync(fp)) return false;
    fs.unlinkSync(fp);
    return true;
  } catch {
    return false;
  }
}

export function listDatasets(): DatasetSummary[] {
  ensureDefaultDataset();
  const entries = fs.readdirSync(DATASETS_DIR).filter((f) => f.endsWith('.json'));
  const summaries: DatasetSummary[] = [];
  for (const file of entries) {
    const fp = path.resolve(DATASETS_DIR, file);
    if (!fp.startsWith(DATASETS_DIR + path.sep)) continue;
    try {
      const rec = JSON.parse(fs.readFileSync(fp, 'utf8')) as StoredDatasetRecord;
      summaries.push(toDatasetSummary(rec));
    } catch {
      // skip corrupt record
    }
  }
  return summaries.sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
}
