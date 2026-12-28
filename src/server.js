'use strict';
// Sleigh Scout web server. Serves the Ugly Sweater dashboard on the Sprite URL (port 8080).
const http = require('node:http');
const scout = require('./scout');
const { renderDashboard } = require('./ui');

const PORT = Number(process.env.PORT || process.env.SCOUT_PORT || 8080);
const HOST = '0.0.0.0';
const SCAN_HOUR_UTC = Number(process.env.SCOUT_HOUR_UTC || 3); // 08:30 IST daily

function send(res, status, body, type = 'application/json; charset=utf-8', extra = {}) {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', ...extra });
  res.end(body);
}

function statusPayload() {
  let gateway = null;
  try {
    const g = scout.resolveGateway();
    gateway = { connected: Boolean(g.base), source: g.source, host: (() => { try { return new URL(g.base).host; } catch { return null; } })() };
  } catch (e) {
    gateway = { connected: false, source: 'error', message: e.message };
  }
  const digest = scout.latestDigest();
  return {
    agent: 'Sleigh Scout',
    ok: true,
    connector: gateway,
    lastDigestAt: digest ? digest.generatedAt : null,
    lastDigestDate: digest ? digest.date : null,
    nextDailyScanUtcHour: SCAN_HOUR_UTC,
  };
}

async function runScan(res) {
  try {
    const digest = await scout.scan({ publish: true });
    send(res, 200, JSON.stringify({ ok: true, digest }));
  } catch (e) {
    send(res, 502, JSON.stringify({ ok: false, error: e.message, code: e.code || null, setupUrl: e.setupUrl || null }));
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
      const digest = scout.latestDigest();
      const profile = scout.loadProfile();
      return send(res, 200, renderDashboard({ digest, status: statusPayload(), profile }), 'text/html; charset=utf-8');
    }
    if (req.method === 'GET' && url.pathname === '/api/digest') {
      return send(res, 200, JSON.stringify({ ok: true, digest: scout.latestDigest() }));
    }
    if (req.method === 'GET' && url.pathname === '/api/status') {
      return send(res, 200, JSON.stringify(statusPayload()));
    }
    if (req.method === 'GET' && url.pathname === '/digest.md') {
      const digest = scout.latestDigest();
      if (!digest) return send(res, 404, 'No digest yet. Run a scan first.\n', 'text/plain; charset=utf-8');
      return send(res, 200, scout.digestToMarkdown(digest), 'text/markdown; charset=utf-8');
    }
    if (url.pathname === '/api/refresh' && (req.method === 'POST' || req.method === 'GET')) {
      return runScan(res);
    }
    if (url.pathname === '/healthz') {
      return send(res, 200, JSON.stringify({ ok: true }));
    }
    return send(res, 404, JSON.stringify({ ok: false, error: 'not found' }));
  } catch (e) {
    return send(res, 500, JSON.stringify({ ok: false, error: e.message }));
  }
});

// Daily scheduler: run at SCAN_HOUR_UTC once per UTC day, and once on boot if there is no digest yet.
let lastAttemptDate = null;
let attempting = false;

async function tick() {
  if (attempting) return;
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const state = scout.loadState();
  const lastDate = state.lastDigest ? state.lastDigest.date : null;
  const due = now.getUTCHours() >= SCAN_HOUR_UTC && lastDate !== today;
  if (!due || lastAttemptDate === today) return;
  lastAttemptDate = today;
  attempting = true;
  try {
    const d = await scout.scan({ publish: true });
    console.log(`[sleigh-scout] daily scan done: ${d.items.length} items, ${d.stats.unique} unique, errors=${d.errors.length}`);
  } catch (e) {
    console.error('[sleigh-scout] daily scan failed:', e.message);
  } finally {
    attempting = false;
  }
}

server.listen(PORT, HOST, async () => {
  console.log(`[sleigh-scout] Ugly Sweater dashboard on http://${HOST}:${PORT}`);
  const state = scout.loadState();
  if (!state.lastDigest) console.log('[sleigh-scout] no digest yet, running first scan...');
  // Catch up on the daily scan at every wake: tick() is a no-op if today's digest already exists.
  setImmediate(tick);
  setInterval(tick, 15 * 60 * 1000).unref();
});

module.exports = server;
