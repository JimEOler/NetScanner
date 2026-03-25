// ==================== lib/auth/session.js ====================
// filepath: lib/auth/session.js

import { getIronSession } from 'iron-session';
import { cookies } from 'next/headers';

export const sessionOptions = {
  password: process.env.SESSION_SECRET || 'dev-fallback-secret-do-not-use-in-production!!',
  cookieName: 'nvs-session',
  cookieOptions: {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    maxAge: 60 * 60 * 8, // 8 hours
  },
};

export async function getSession() {
  return getIronSession(await cookies(), sessionOptions);
}

export async function requireSession() {
  const session = await getSession();
  if (!session.userId) {
    const err = new Error('Unauthorized');
    err.status = 401;
    throw err;
  }
  return session;
}


// ==================== lib/auth/password.js ====================
// filepath: lib/auth/password.js

import bcrypt from 'bcryptjs';

const ROUNDS = 12;

export async function hashPassword(plain) {
  return bcrypt.hash(plain, ROUNDS);
}

export async function verifyPassword(plain, hash) {
  return bcrypt.compare(plain, hash);
}


// ==================== lib/auth/firstRun.js ====================
// filepath: lib/auth/firstRun.js

import path from 'path';
import { existsSync, readFileSync } from 'fs';

const DATA_DIR = process.env.DATA_DIR || './data';

export function checkFirstRun() {
  const usersFile = path.join(DATA_DIR, 'users.json');
  if (!existsSync(usersFile)) return true;
  try {
    const users = JSON.parse(readFileSync(usersFile, 'utf8'));
    return !Array.isArray(users) || users.length === 0;
  } catch {
    return true;
  }
}


// ==================== lib/storage/fileStore.js ====================
// filepath: lib/storage/fileStore.js

import lockfile from 'proper-lockfile';
import { readFileSync, writeFileSync, renameSync, existsSync, mkdirSync } from 'fs';
import path from 'path';

export function ensureDir(dir) {
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
}

export function initStore(filePath, defaultData = []) {
  ensureDir(path.dirname(filePath));
  if (!existsSync(filePath)) {
    writeFileSync(filePath, JSON.stringify(defaultData, null, 2), 'utf8');
  }
}

export function readStore(filePath, defaultData = []) {
  initStore(filePath, defaultData);
  try {
    return JSON.parse(readFileSync(filePath, 'utf8'));
  } catch {
    return defaultData;
  }
}

export async function writeStore(filePath, data) {
  initStore(filePath);
  const release = await lockfile.lock(filePath, {
    retries: { retries: 5, minTimeout: 100 },
  });
  try {
    const tmp = `${filePath}.tmp`;
    writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
    renameSync(tmp, filePath);
  } finally {
    await release();
  }
}


// ==================== lib/storage/assetsStore.js ====================
// filepath: lib/storage/assetsStore.js

import path from 'path';
import { randomUUID } from 'crypto';
import { readStore, writeStore } from './fileStore.js';

const dataDir = () => process.env.DATA_DIR || './data';
const filePath = () => path.join(dataDir(), 'assets.json');

export function getAssets() {
  return readStore(filePath());
}

export function getAsset(id) {
  return getAssets().find((a) => a.id === id) || null;
}

export async function createAsset(data) {
  const assets = getAssets();
  const asset = {
    id: randomUUID(),
    ...data,
    createdAt: new Date().toISOString(),
  };
  assets.push(asset);
  await writeStore(filePath(), assets);
  return asset;
}

export async function updateAsset(id, data) {
  const assets = getAssets();
  const idx = assets.findIndex((a) => a.id === id);
  if (idx === -1) return null;
  assets[idx] = { ...assets[idx], ...data, updatedAt: new Date().toISOString() };
  await writeStore(filePath(), assets);
  return assets[idx];
}

export async function deleteAsset(id) {
  const assets = getAssets();
  const next = assets.filter((a) => a.id !== id);
  if (next.length === assets.length) return false;
  await writeStore(filePath(), next);
  return true;
}


// ==================== lib/storage/schedulesStore.js ====================
// filepath: lib/storage/schedulesStore.js

import path from 'path';
import { randomUUID } from 'crypto';
import { readStore, writeStore } from './fileStore.js';

const filePath = () => path.join(process.env.DATA_DIR || './data', 'schedules.json');

export function getSchedules() {
  return readStore(filePath());
}

export function getSchedule(id) {
  return getSchedules().find((s) => s.id === id) || null;
}

export async function createSchedule(data) {
  const schedules = getSchedules();
  const schedule = {
    id: randomUUID(),
    enabled: true,
    ...data,
    createdAt: new Date().toISOString(),
  };
  schedules.push(schedule);
  await writeStore(filePath(), schedules);
  return schedule;
}

export async function updateSchedule(id, data) {
  const schedules = getSchedules();
  const idx = schedules.findIndex((s) => s.id === id);
  if (idx === -1) return null;
  schedules[idx] = { ...schedules[idx], ...data, updatedAt: new Date().toISOString() };
  await writeStore(filePath(), schedules);
  return schedules[idx];
}

export async function deleteSchedule(id) {
  const schedules = getSchedules();
  const next = schedules.filter((s) => s.id !== id);
  if (next.length === schedules.length) return false;
  await writeStore(filePath(), next);
  return true;
}


// ==================== lib/storage/scansStore.js ====================
// filepath: lib/storage/scansStore.js

import path from 'path';
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'fs';
import { ensureDir, readStore, writeStore } from './fileStore.js';

const scansDir = () => path.join(process.env.DATA_DIR || './data', 'scans');
const scanPath = (id) => path.join(scansDir(), `${id}.json`);

export function ensureScansDir() {
  ensureDir(scansDir());
}

export async function createScan(scan) {
  ensureScansDir();
  writeFileSync(scanPath(scan.id), JSON.stringify(scan, null, 2), 'utf8');
  return scan;
}

export async function updateScan(scanId, updates) {
  const p = scanPath(scanId);
  if (!existsSync(p)) return null;
  const existing = readStore(p, {});
  const updated = { ...existing, ...updates };
  await writeStore(p, updated);
  return updated;
}

export function getScan(scanId) {
  const p = scanPath(scanId);
  if (!existsSync(p)) return null;
  try {
    return JSON.parse(readFileSync(p, 'utf8'));
  } catch {
    return null;
  }
}

export function listScans({ assetId } = {}) {
  ensureScansDir();
  const files = readdirSync(scansDir()).filter((f) => f.endsWith('.json'));
  const scans = files
    .map((f) => {
      try {
        const data = JSON.parse(readFileSync(path.join(scansDir(), f), 'utf8'));
        const { results, ...summary } = data;
        return {
          ...summary,
          portCount: (results || []).reduce((acc, h) => acc + (h.ports?.length || 0), 0),
          vulnCount: (results || []).reduce(
            (acc, h) => acc + (h.ports || []).reduce((a, p) => a + (p.cves?.length || 0), 0),
            0
          ),
        };
      } catch {
        return null;
      }
    })
    .filter(Boolean);
  const filtered = assetId ? scans.filter((s) => s.assetId === assetId) : scans;
  return filtered.sort((a, b) => new Date(b.startedAt) - new Date(a.startedAt));
}


// ==================== lib/storage/usersStore.js ====================
// filepath: lib/storage/usersStore.js

import path from 'path';
import { readStore, writeStore } from './fileStore.js';

const filePath = () => path.join(process.env.DATA_DIR || './data', 'users.json');

export function getUsers() {
  return readStore(filePath());
}

export function getUserById(id) {
  return getUsers().find((u) => u.id === id) || null;
}

export async function createUser(user) {
  const users = getUsers();
  users.push(user);
  await writeStore(filePath(), users);
  return user;
}

export async function updateUser(id, data) {
  const users = getUsers();
  const idx = users.findIndex((u) => u.id === id);
  if (idx === -1) return null;
  users[idx] = { ...users[idx], ...data };
  await writeStore(filePath(), users);
  return users[idx];
}


// ==================== lib/storage/auditStore.js ====================
// filepath: lib/storage/auditStore.js

import path from 'path';
import { appendFileSync, existsSync, mkdirSync } from 'fs';

const logPath = () => path.join(process.env.DATA_DIR || './data', 'audit.log');

export function appendAuditLog(event) {
  const dir = path.dirname(logPath());
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  const entry = JSON.stringify({ timestamp: new Date().toISOString(), ...event });
  try {
    appendFileSync(logPath(), entry + '\n', 'utf8');
  } catch (err) {
    console.error('[Audit] Write failed:', err.message);
  }
}


// ==================== lib/validation/assetSchema.js ====================
// filepath: lib/validation/assetSchema.js

import { z } from 'zod';

const ipRegex   = /^(\d{1,3}\.){3}\d{1,3}$/;
const cidrRegex = /^(\d{1,3}\.){3}\d{1,3}\/(\d|[1-2]\d|3[0-2])$/;
const hostRegex = /^(?!-)[A-Za-z0-9-]{1,63}(?<!-)(\.[A-Za-z0-9-]{1,63})*$/;
const portRegex = /^(\d+(-\d+)?(,\d+(-\d+)?)*)$/;

function validIP(val) {
  if (!ipRegex.test(val)) return false;
  return val.split('.').every((o) => parseInt(o, 10) <= 255);
}

export const assetSchema = z.object({
  name: z.string().min(1, 'Name is required').max(100),
  target: z
    .string()
    .min(1, 'Target is required')
    .refine(
      (v) => validIP(v) || cidrRegex.test(v) || hostRegex.test(v),
      { message: 'Must be a valid IP address, CIDR range, or hostname' }
    ),
  portRange: z
    .string()
    .optional()
    .refine(
      (v) => {
        if (!v) return true;
        if (!portRegex.test(v)) return false;
        return v.split(',').every((part) => {
          const [a, b] = part.split('-').map(Number);
          return a >= 1 && a <= 65535 && (b === undefined || (b >= a && b <= 65535));
        });
      },
      { message: 'Invalid port range. Use: 80, 1-1024, or 80,443,8080' }
    ),
  tags: z.array(z.string()).optional().default([]),
});


// ==================== lib/validation/scheduleSchema.js ====================
// filepath: lib/validation/scheduleSchema.js

import { z } from 'zod';
import { parseExpression } from 'cron-parser';

export const scheduleSchema = z.object({
  name: z.string().min(1, 'Name is required').max(100),
  assetIds: z.array(z.string().uuid()).min(1, 'Select at least one asset'),
  cronExpression: z
    .string()
    .min(1, 'Cron expression is required')
    .refine(
      (v) => {
        try {
          parseExpression(v);
          return true;
        } catch {
          return false;
        }
      },
      { message: 'Invalid cron expression' }
    ),
  portRange: z
    .string()
    .optional()
    .refine(
      (v) => {
        if (!v) return true;
        return /^(\d+(-\d+)?(,\d+(-\d+)?)*)$/.test(v);
      },
      { message: 'Invalid port range format' }
    ),
  enabled: z.boolean().optional().default(true),
});
