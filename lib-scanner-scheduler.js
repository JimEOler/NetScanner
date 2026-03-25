// ==================== lib/scanner/nmapRunner.js ====================
// filepath: lib/scanner/nmapRunner.js

import { spawn } from 'child_process';
import { XMLParser } from 'fast-xml-parser';

const NMAP = process.env.NMAP_PATH || 'nmap';

export async function runNmap(target, portRange = '1-1024') {
  return new Promise((resolve, reject) => {
    // Reject targets that look like flags to prevent injection
    if (/^-/.test(target.trim())) {
      return reject(new Error(`Invalid target: ${target}`));
    }

    const args = [
      '-sV',             // Service/version detection
      '--open',          // Only show open ports
      '-p', portRange,
      '--host-timeout', '300',
      '-T4',             // Aggressive timing
      '-oX', '-',        // XML to stdout
      target,
    ];

    const proc = spawn(NMAP, args, { shell: false });
    let stdout = '';
    let stderr = '';

    proc.stdout.on('data', (d) => (stdout += d));
    proc.stderr.on('data', (d) => (stderr += d));

    proc.on('error', (err) =>
      reject(new Error(`Failed to spawn nmap: ${err.message}. Is nmap installed and on PATH?`))
    );

    proc.on('close', (code) => {
      if (code !== 0 && !stdout.includes('<nmaprun')) {
        return reject(new Error(`nmap exited ${code}: ${stderr.slice(0, 300)}`));
      }
      try {
        resolve(parseNmapXml(stdout));
      } catch (e) {
        reject(e);
      }
    });
  });
}

function parseNmapXml(xml) {
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '',
    isArray: (name) => ['host', 'port', 'hostname', 'address', 'script'].includes(name),
  });

  const doc = parser.parse(xml);
  const hosts = doc?.nmaprun?.host || [];

  return hosts
    .filter((h) => h?.status?.state === 'up')
    .map((h) => {
      const addrs = Array.isArray(h.address) ? h.address : h.address ? [h.address] : [];
      const ip = addrs.find((a) => a.addrtype === 'ipv4')?.addr || addrs[0]?.addr || 'unknown';

      const hostnames = (h.hostnames?.hostname || []).map((hn) => hn.name).filter(Boolean);

      const rawPorts = h.ports?.port || [];
      const ports = rawPorts
        .filter((p) => p?.state?.state === 'open')
        .map((p) => ({
          port:      parseInt(p.portid, 10),
          protocol:  p.protocol || 'tcp',
          state:     p.state?.state || 'open',
          service:   p.service?.name || 'unknown',
          product:   p.service?.product || '',
          version:   p.service?.version || '',
          extraInfo: p.service?.extrainfo || '',
          cpe:       p.service?.cpe || '',
        }));

      return { ip, hostnames, ports };
    });
}


// ==================== lib/scanner/bannerGrabber.js ====================
// filepath: lib/scanner/bannerGrabber.js

import net from 'net';
import tls from 'tls';

const TIMEOUT_MS   = 5000;
const BANNER_LIMIT = 1024;
const TLS_PORTS    = new Set([443, 465, 636, 993, 995, 8443]);
const HTTP_PORTS   = new Set([80, 8080, 8000, 8008]);

export async function grabBanner(host, port) {
  const useTLS = TLS_PORTS.has(port);

  return new Promise((resolve) => {
    let socket;
    const done = (result) => {
      if (socket && !socket.destroyed) socket.destroy();
      resolve(result);
    };

    const timer = setTimeout(() => done(null), TIMEOUT_MS);

    const onData = (data) => {
      clearTimeout(timer);
      done(data.toString('utf8', 0, BANNER_LIMIT).trim() || null);
    };

    const onError = () => {
      clearTimeout(timer);
      done(null);
    };

    if (useTLS) {
      socket = tls.connect({ host, port, rejectUnauthorized: false }, () => {
        if (HTTP_PORTS.has(port) || port === 443 || port === 8443) {
          socket.write(`HEAD / HTTP/1.0\r\nHost: ${host}\r\n\r\n`);
        }
      });
    } else {
      socket = net.createConnection({ host, port });
      socket.on('connect', () => {
        if (HTTP_PORTS.has(port)) {
          socket.write(`HEAD / HTTP/1.0\r\nHost: ${host}\r\n\r\n`);
        }
      });
    }

    socket.setTimeout(TIMEOUT_MS);
    socket.on('data',    onData);
    socket.on('error',   onError);
    socket.on('timeout', onError);
  });
}

export async function grabBanners(host, ports) {
  const results = {};
  await Promise.allSettled(
    ports.map(async ({ port }) => {
      const banner = await grabBanner(host, port);
      if (banner) results[port] = banner;
    })
  );
  return results;
}


// ==================== lib/scanner/exploitLookup.js ====================
// filepath: lib/scanner/exploitLookup.js

const NVD_BASE      = 'https://services.nvd.nist.gov/rest/json/cves/2.0';
const EDBBASE       = process.env.EXPLOIT_DB_BASE_URL || 'https://www.exploit-db.com';
const FETCH_TIMEOUT = 10_000;

export async function lookupCVEs(service, product, version) {
  const q = [product, version].filter(Boolean).join(' ').trim();
  if (!q && !service) return [];

  const keyword = q || service;

  try {
    const params = new URLSearchParams({ keywordSearch: keyword, resultsPerPage: '10' });
    const headers = { Accept: 'application/json' };
    if (process.env.NVD_API_KEY) headers['apiKey'] = process.env.NVD_API_KEY;

    const res = await fetch(`${NVD_BASE}?${params}`, {
      headers,
      signal: AbortSignal.timeout(FETCH_TIMEOUT),
    });

    if (!res.ok) {
      console.warn(`[CVE] NVD returned ${res.status} for "${keyword}"`);
      return [];
    }

    const data = await res.json();

    return (data.vulnerabilities || []).map(({ cve }) => ({
      id:          cve.id,
      description: cve.descriptions?.find((d) => d.lang === 'en')?.value || '',
      severity:
        cve.metrics?.cvssMetricV31?.[0]?.cvssData?.baseSeverity ||
        cve.metrics?.cvssMetricV2?.[0]?.baseSeverity ||
        'UNKNOWN',
      score:
        cve.metrics?.cvssMetricV31?.[0]?.cvssData?.baseScore ||
        cve.metrics?.cvssMetricV2?.[0]?.cvssData?.baseScore ||
        null,
      published:   cve.published,
      references:  (cve.references || []).slice(0, 3).map((r) => r.url),
    }));
  } catch (err) {
    console.warn('[CVE] Lookup failed:', err.message);
    return [];
  }
}

export async function lookupExploits(cveId) {
  if (!cveId) return [];
  try {
    const res = await fetch(`${EDBBASE}/search?cve=${encodeURIComponent(cveId)}&json=true`, {
      headers: { Accept: 'application/json', 'User-Agent': 'NVS/0.1.0' },
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return [];
    const data = await res.json();
    return (data.data || []).slice(0, 5).map((e) => ({
      id:    e.id,
      title: e.description || e.title || '',
      date:  e.date_published || e.date || '',
      type:  e.type || '',
      url:   `${EDBBASE}/exploits/${e.id}`,
    }));
  } catch {
    return [];
  }
}


// ==================== lib/scanner/scanPipeline.js ====================
// filepath: lib/scanner/scanPipeline.js

import { randomUUID } from 'crypto';
import { runNmap }       from './nmapRunner.js';
import { grabBanners }   from './bannerGrabber.js';
import { lookupCVEs }    from './exploitLookup.js';
import { getAsset }      from '../storage/assetsStore.js';
import { createScan, updateScan } from '../storage/scansStore.js';
import { appendAuditLog } from '../storage/auditStore.js';

export async function triggerScan({ assetId, portRange = '1-1024', scheduleId = null, triggeredBy = 'system' }) {
  const asset = getAsset(assetId);
  if (!asset) throw new Error(`Asset ${assetId} not found`);

  const scanId = randomUUID();
  const scan = {
    id:          scanId,
    assetId,
    assetName:   asset.name,
    target:      asset.target,
    portRange,
    scheduleId,
    triggeredBy,
    status:      'running',
    startedAt:   new Date().toISOString(),
    results:     [],
  };

  await createScan(scan);
  appendAuditLog({ event: 'scan_triggered', scanId, assetId, target: asset.target, triggeredBy });

  // Fire-and-forget — caller gets the scanId immediately for polling
  runScanAsync(scan).catch((err) => {
    console.error(`[Scanner] Scan ${scanId} failed:`, err.message);
    updateScan(scanId, {
      status:      'error',
      error:       err.message,
      completedAt: new Date().toISOString(),
    });
  });

  return scanId;
}

async function runScanAsync(scan) {
  const nmapResults = await runNmap(scan.target, scan.portRange);
  const hosts = [];

  for (const host of nmapResults) {
    const banners = await grabBanners(host.ip, host.ports);

    const portsWithVulns = await Promise.all(
      host.ports.map(async (port) => {
        const cves = await lookupCVEs(port.service, port.product, port.version);
        return { ...port, banner: banners[port.port] || null, cves };
      })
    );

    hosts.push({ ...host, ports: portsWithVulns });
  }

  await updateScan(scan.id, {
    status:      'complete',
    completedAt: new Date().toISOString(),
    results:     hosts,
  });

  appendAuditLog({
    event:      'scan_complete',
    scanId:     scan.id,
    assetId:    scan.assetId,
    hostsFound: hosts.length,
    portsFound: hosts.reduce((a, h) => a + h.ports.length, 0),
  });
}


// ==================== lib/scheduler/cronRunner.js ====================
// filepath: lib/scheduler/cronRunner.js

import cron from 'node-cron';
import { readStore } from '../storage/fileStore.js';
import { triggerScan } from '../scanner/scanPipeline.js';
import path from 'path';

const schedulesFile = () =>
  path.join(process.env.DATA_DIR || './data', 'schedules.json');

const activeTasks = new Map(); // scheduleId → ScheduledTask

export async function initCronRunner() {
  console.log('[CronRunner] Initializing...');
  loadSchedules();
}

export function reloadSchedules() {
  for (const task of activeTasks.values()) task.stop();
  activeTasks.clear();
  loadSchedules();
}

function loadSchedules() {
  try {
    const schedules = readStore(schedulesFile(), []);

    // Remove tasks for deleted/disabled schedules
    for (const [id, task] of activeTasks) {
      const still = schedules.find((s) => s.id === id && s.enabled);
      if (!still) {
        task.stop();
        activeTasks.delete(id);
      }
    }

    // Register new enabled schedules
    for (const schedule of schedules) {
      if (!schedule.enabled || activeTasks.has(schedule.id)) continue;
      if (!cron.validate(schedule.cronExpression)) {
        console.warn(`[CronRunner] Invalid cron for schedule "${schedule.name}": ${schedule.cronExpression}`);
        continue;
      }

      const task = cron.schedule(schedule.cronExpression, async () => {
        console.log(`[CronRunner] Firing "${schedule.name}" (${schedule.id})`);
        for (const assetId of schedule.assetIds) {
          try {
            await triggerScan({
              assetId,
              portRange:   schedule.portRange || '1-1024',
              scheduleId:  schedule.id,
              triggeredBy: 'schedule',
            });
          } catch (err) {
            console.error(`[CronRunner] Scan error for asset ${assetId}:`, err.message);
          }
        }
      });

      activeTasks.set(schedule.id, task);
    }

    console.log(`[CronRunner] ${activeTasks.size} active job(s).`);
  } catch (err) {
    console.error('[CronRunner] Failed to load schedules:', err.message);
  }
}


// ==================== instrumentation.js ====================
// filepath: instrumentation.js
// Runs once on Next.js server startup (Node.js runtime only)

let started = false;

export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs' && !started) {
    started = true;
    try {
      const { initCronRunner } = await import('./lib/scheduler/cronRunner.js');
      await initCronRunner();
    } catch (err) {
      console.error('[Instrumentation] CronRunner init failed:', err.message);
    }
  }
}
