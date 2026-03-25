// ==================== app/api/health/route.js ====================
// filepath: app/api/health/route.js

import { NextResponse } from 'next/server';

export function GET() {
  return NextResponse.json({ status: 'ok', ts: new Date().toISOString() });
}


// ==================== app/api/setup/route.js ====================
// filepath: app/api/setup/route.js

import { NextResponse } from 'next/server';
import { randomUUID } from 'crypto';
import { checkFirstRun } from '@/lib/auth/firstRun';
import { hashPassword } from '@/lib/auth/password';
import { createUser } from '@/lib/storage/usersStore';
import { appendAuditLog } from '@/lib/storage/auditStore';

export async function POST(req) {
  if (!checkFirstRun()) {
    return NextResponse.json({ error: 'Setup already complete' }, { status: 403 });
  }

  const body = await req.json().catch(() => ({}));
  const { username, password } = body;

  if (!username || !password) {
    return NextResponse.json({ error: 'username and password required' }, { status: 400 });
  }
  if (username.includes(' ') || username.length < 2) {
    return NextResponse.json({ error: 'Invalid username' }, { status: 400 });
  }
  if (password.length < 8) {
    return NextResponse.json({ error: 'Password must be at least 8 characters' }, { status: 400 });
  }

  const hash = await hashPassword(password);
  const user = await createUser({ id: randomUUID(), username, passwordHash: hash, createdAt: new Date().toISOString() });
  appendAuditLog({ event: 'setup_complete', userId: user.id, username });

  return NextResponse.json({ ok: true }, { status: 201 });
}


// ==================== app/api/auth/login/route.js ====================
// filepath: app/api/auth/login/route.js

import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth/session';
import { verifyPassword } from '@/lib/auth/password';
import { getUsers } from '@/lib/storage/usersStore';
import { appendAuditLog } from '@/lib/storage/auditStore';

export async function POST(req) {
  const { username, password } = await req.json().catch(() => ({}));

  if (!username || !password) {
    return NextResponse.json({ error: 'username and password required' }, { status: 400 });
  }

  const user = getUsers().find((u) => u.username === username);
  const valid = user ? await verifyPassword(password, user.passwordHash) : false;

  if (!valid) {
    appendAuditLog({ event: 'login_failed', username });
    return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
  }

  const session = await getSession();
  session.userId   = user.id;
  session.username = user.username;
  await session.save();

  appendAuditLog({ event: 'login_success', userId: user.id, username });
  return NextResponse.json({ ok: true });
}


// ==================== app/api/auth/logout/route.js ====================
// filepath: app/api/auth/logout/route.js

import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth/session';
import { appendAuditLog } from '@/lib/storage/auditStore';

export async function POST() {
  const session = await getSession();
  appendAuditLog({ event: 'logout', userId: session.userId });
  session.destroy();
  return NextResponse.json({ ok: true });
}


// ==================== app/api/auth/change-password/route.js ====================
// filepath: app/api/auth/change-password/route.js

import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { verifyPassword, hashPassword } from '@/lib/auth/password';
import { getUserById, updateUser } from '@/lib/storage/usersStore';
import { appendAuditLog } from '@/lib/storage/auditStore';

export async function POST(req) {
  let session;
  try { session = await requireSession(); }
  catch { return NextResponse.json({ error: 'Unauthorized' }, { status: 401 }); }

  const { currentPassword, newPassword } = await req.json().catch(() => ({}));
  if (!currentPassword || !newPassword) {
    return NextResponse.json({ error: 'currentPassword and newPassword required' }, { status: 400 });
  }
  if (newPassword.length < 8) {
    return NextResponse.json({ error: 'Password must be at least 8 characters' }, { status: 400 });
  }

  const user = getUserById(session.userId);
  if (!user || !(await verifyPassword(currentPassword, user.passwordHash))) {
    return NextResponse.json({ error: 'Current password is incorrect' }, { status: 403 });
  }

  await updateUser(user.id, { passwordHash: await hashPassword(newPassword) });
  appendAuditLog({ event: 'password_changed', userId: user.id });

  return NextResponse.json({ ok: true });
}


// ==================== app/api/assets/route.js ====================
// filepath: app/api/assets/route.js

import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { getAssets, createAsset } from '@/lib/storage/assetsStore';
import { assetSchema } from '@/lib/validation/assetSchema';

export async function GET() {
  try { await requireSession(); }
  catch { return NextResponse.json({ error: 'Unauthorized' }, { status: 401 }); }

  return NextResponse.json(getAssets());
}

export async function POST(req) {
  try { await requireSession(); }
  catch { return NextResponse.json({ error: 'Unauthorized' }, { status: 401 }); }

  const body = await req.json().catch(() => ({}));
  const result = assetSchema.safeParse(body);

  if (!result.success) {
    const fields = {};
    for (const i of result.error.issues) fields[i.path[0]] = i.message;
    return NextResponse.json({ error: 'Validation failed', fields }, { status: 400 });
  }

  const asset = await createAsset(result.data);
  return NextResponse.json(asset, { status: 201 });
}


// ==================== app/api/assets/[id]/route.js ====================
// filepath: app/api/assets/[id]/route.js

import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { getAsset, updateAsset, deleteAsset } from '@/lib/storage/assetsStore';
import { assetSchema } from '@/lib/validation/assetSchema';

export async function GET(_, { params }) {
  try { await requireSession(); }
  catch { return NextResponse.json({ error: 'Unauthorized' }, { status: 401 }); }

  const asset = getAsset(params.id);
  if (!asset) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return NextResponse.json(asset);
}

export async function PUT(req, { params }) {
  try { await requireSession(); }
  catch { return NextResponse.json({ error: 'Unauthorized' }, { status: 401 }); }

  const body = await req.json().catch(() => ({}));
  const result = assetSchema.partial().safeParse(body);

  if (!result.success) {
    const fields = {};
    for (const i of result.error.issues) fields[i.path[0]] = i.message;
    return NextResponse.json({ error: 'Validation failed', fields }, { status: 400 });
  }

  const updated = await updateAsset(params.id, result.data);
  if (!updated) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return NextResponse.json(updated);
}

export async function DELETE(_, { params }) {
  try { await requireSession(); }
  catch { return NextResponse.json({ error: 'Unauthorized' }, { status: 401 }); }

  const ok = await deleteAsset(params.id);
  if (!ok) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return NextResponse.json({ ok: true });
}


// ==================== app/api/schedules/route.js ====================
// filepath: app/api/schedules/route.js

import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { getSchedules, createSchedule } from '@/lib/storage/schedulesStore';
import { scheduleSchema } from '@/lib/validation/scheduleSchema';
import { reloadSchedules } from '@/lib/scheduler/cronRunner';

export async function GET() {
  try { await requireSession(); }
  catch { return NextResponse.json({ error: 'Unauthorized' }, { status: 401 }); }
  return NextResponse.json(getSchedules());
}

export async function POST(req) {
  try { await requireSession(); }
  catch { return NextResponse.json({ error: 'Unauthorized' }, { status: 401 }); }

  const body = await req.json().catch(() => ({}));
  const result = scheduleSchema.safeParse(body);

  if (!result.success) {
    const fields = {};
    for (const i of result.error.issues) fields[i.path[0]] = i.message;
    return NextResponse.json({ error: 'Validation failed', fields }, { status: 400 });
  }

  const schedule = await createSchedule(result.data);
  reloadSchedules(); // hot-reload cron jobs
  return NextResponse.json(schedule, { status: 201 });
}


// ==================== app/api/schedules/[id]/route.js ====================
// filepath: app/api/schedules/[id]/route.js

import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { getSchedule, updateSchedule, deleteSchedule } from '@/lib/storage/schedulesStore';
import { scheduleSchema } from '@/lib/validation/scheduleSchema';
import { reloadSchedules } from '@/lib/scheduler/cronRunner';

export async function GET(_, { params }) {
  try { await requireSession(); }
  catch { return NextResponse.json({ error: 'Unauthorized' }, { status: 401 }); }

  const s = getSchedule(params.id);
  if (!s) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return NextResponse.json(s);
}

export async function PUT(req, { params }) {
  try { await requireSession(); }
  catch { return NextResponse.json({ error: 'Unauthorized' }, { status: 401 }); }

  const body = await req.json().catch(() => ({}));
  const result = scheduleSchema.partial().safeParse(body);

  if (!result.success) {
    const fields = {};
    for (const i of result.error.issues) fields[i.path[0]] = i.message;
    return NextResponse.json({ error: 'Validation failed', fields }, { status: 400 });
  }

  const updated = await updateSchedule(params.id, result.data);
  if (!updated) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  reloadSchedules();
  return NextResponse.json(updated);
}

export async function DELETE(_, { params }) {
  try { await requireSession(); }
  catch { return NextResponse.json({ error: 'Unauthorized' }, { status: 401 }); }

  const ok = await deleteSchedule(params.id);
  if (!ok) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  reloadSchedules();
  return NextResponse.json({ ok: true });
}


// ==================== app/api/scans/route.js ====================
// filepath: app/api/scans/route.js

import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { listScans } from '@/lib/storage/scansStore';
import { triggerScan } from '@/lib/scanner/scanPipeline';

export async function GET(req) {
  let session;
  try { session = await requireSession(); }
  catch { return NextResponse.json({ error: 'Unauthorized' }, { status: 401 }); }

  const { searchParams } = new URL(req.url);
  const assetId = searchParams.get('assetId') || undefined;
  return NextResponse.json(listScans({ assetId }));
}

export async function POST(req) {
  let session;
  try { session = await requireSession(); }
  catch { return NextResponse.json({ error: 'Unauthorized' }, { status: 401 }); }

  const { assetId, portRange } = await req.json().catch(() => ({}));
  if (!assetId) return NextResponse.json({ error: 'assetId required' }, { status: 400 });

  try {
    const scanId = await triggerScan({
      assetId,
      portRange: portRange || '1-1024',
      triggeredBy: session.username,
    });
    return NextResponse.json({ scanId }, { status: 201 });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 400 });
  }
}


// ==================== app/api/scans/[scanId]/route.js ====================
// filepath: app/api/scans/[scanId]/route.js

import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { getScan } from '@/lib/storage/scansStore';

export async function GET(_, { params }) {
  try { await requireSession(); }
  catch { return NextResponse.json({ error: 'Unauthorized' }, { status: 401 }); }

  const scan = getScan(params.scanId);
  if (!scan) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return NextResponse.json(scan);
}
