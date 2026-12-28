'use strict';

// Sleigh Scout core.
// Talks to GitHub ONLY through the Sprites connector gateway. No token lives here.

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = process.env.SCOUT_DATA_DIR || path.join(os.homedir(), '.sleigh-scout');
const PROFILE_PATH = process.env.SCOUT_PROFILE || path.join(ROOT, 'profile.json');
const STATE_PATH = path.join(DATA_DIR, 'state.json');
const DIGEST_DIR = path.join(DATA_DIR, 'digests');

function ensureDirs() {
  fs.mkdirSync(DIGEST_DIR, { recursive: true });
}

function loadProfile() {
  return JSON.parse(fs.readFileSync(PROFILE_PATH, 'utf8'));
}

function loadState() {
  try {
    return JSON.parse(fs.readFileSync(STATE_PATH, 'utf8'));
  } catch {
    return { seen: {}, lastDigest: null, published: {} };
  }
}

function saveState(state) {
  ensureDirs();
  fs.writeFileSync(STATE_PATH, JSON.stringify(state, null, 2));
}

// --- Connector gateway discovery -------------------------------------------

function trySpriteEnv(args) {
  try {
    const out = execFileSync('sprite-env', args, { encoding: 'utf8', timeout: 15000, stdio: ['ignore', 'pipe', 'ignore'] });
    return JSON.parse(out);
  } catch {
    return null;
  }
}

function findGatewayIn(list) {
  const connections = Array.isArray(list) ? list : (list && (list.connections || list.connectors)) || [];
  for (const c of connections) {
    const provider = String(c.provider || c.type || c.name || '').toLowerCase();
    const base = c.gateway_base_url || (c.connector && c.connector.gateway_base_url);
    if (base && provider.includes('github')) return { base, provider: 'github', source: 'sprite-env' };
  }
  return null;
}

let gatewayCache = null;

function resolveGateway({ fresh = false } = {}) {
  if (process.env.SCOUT_GATEWAY_BASE) {
    return { base: process.env.SCOUT_GATEWAY_BASE.replace(/\/+$/, ''), provider: 'github', source: 'env' };
  }
  if (process.env.SCOUT_CONNECTION_ID) {
    const host = process.env.SCOUT_GATEWAY_HOST || 'https://api.sprites.dev/v1/gateway';
    return { base: `${host.replace(/\/+$/, '')}/github/${process.env.SCOUT_CONNECTION_ID}`, provider: 'github', source: 'env' };
  }
  if (gatewayCache && !fresh) return gatewayCache;

  // Sprites 2: sprite-env connectors find github -> { match, connector: { gateway_base_url } }
  const found = trySpriteEnv(['connectors', 'find', 'github']);
  if (found && found.match === 'connected' && found.connector && found.connector.gateway_base_url) {
    gatewayCache = { base: found.connector.gateway_base_url.replace(/\/+$/, ''), provider: 'github', source: 'sprite-env find' };
    return gatewayCache;
  }
  // Sprites 2: list endpoint inside the Sprite
  if (found && found.match === 'restricted') {
    const err = new Error('The GitHub connector exists, but its access policy denies this Sprite. Ask the Fly.io admin to grant access.');
    err.code = 'restricted';
    err.manageUrl = found.connector && found.connector.manage_url;
    throw err;
  }
  if (found && found.match === 'available') {
    const err = new Error('No GitHub connector is set up in this Fly.io organization yet.');
    err.code = 'available';
    err.setupUrl = found.next_step || (found.connector && found.connector.setup_url);
    throw err;
  }
  // Sprites 1: https://api.sprites.dev/v1/gateway/list
  // Sprites 2: http://sprite.internal/v1/gateway/list
  return { base: null, provider: 'github', source: 'unresolved' };
}

async function gatewayList() {
  const urls = ['http://sprite.internal/v1/gateway/list', 'https://api.sprites.dev/v1/gateway/list'];
  for (const url of urls) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) continue;
      const data = await res.json();
      const hit = findGatewayIn(data);
      if (hit) return { hit, data };
      return { hit: null, data };
    } catch {
      // try next
    }
  }
  return { hit: null, data: null };
}

async function getGateway() {
  try {
    const g = resolveGateway();
    if (g.base) return g;
  } catch (e) {
    if (e.code === 'restricted' || e.code === 'available') throw e;
  }
  // Fall back to the in-Sprite list endpoints.
  const { hit, data } = await gatewayList();
  if (hit) {
    gatewayCache = hit;
    return hit;
  }
  const available = data && Array.isArray(data.available) ? data.available.find((p) => String(p.provider || p.name || '').toLowerCase().includes('github')) : null;
  const err = new Error('Sleigh Scout could not find a GitHub Sprites connector. Add one in Fly.io dashboard: Sprites -> Connectors -> Add connector -> GitHub.');
  err.code = 'no-connector';
  if (available) err.setupUrl = available.setup_url || available.next_step;
  throw err;
}

async function gh(gateway, endpoint, { method = 'GET', body } = {}) {
  const url = `${gateway.base}${endpoint}`;
  const res = await fetch(url, {
    method,
    headers: {
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
      'User-Agent': 'sleigh-scout',
      'X-GitHub-Api-Version': '2022-11-28',
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(25000),
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text.slice(0, 500) }; }
  if (!res.ok) {
    const msg = (data && (data.message || data.error)) || `GitHub gateway returned HTTP ${res.status}`;
    const err = new Error(msg);
    err.status = res.status;
    throw err;
  }
  return data;
}

// --- Scoring ---------------------------------------------------------------

function extractBounty(text) {
  if (!text) return null;
  const patterns = [
    /(?:bounty|reward|prize|pays?|paid)\s*(?:of|is|:|-)?\s*(?:usd|\$|usdc)?\s*\$?\s*(\d[\d,]*(?:\.\d+)?)\s*(k|usd|usdc|dollars)?/i,
    /\$\s?(\d[\d,]*(?:\.\d+)?)\s*(k|usd|usdc)?\s*(?:bounty|reward|prize)/i,
  ];
  for (const re of patterns) {
    const m = text.match(re);
    if (m) {
      let n = parseFloat(m[1].replace(/,/g, ''));
      if (m[2] && /^k$/i.test(m[2])) n *= 1000;
      if (n >= 5) return Math.round(n);
    }
  }
  return null;
}

function scoreItem(issue, source, profile, now) {
  const text = `${issue.title || ''}\n${issue.body || ''}`.toLowerCase();
  const labels = (issue.labels || []).map((l) => (typeof l === 'string' ? { name: l, color: '888888' } : l));
  const labelText = labels.map((l) => l.name).join(', ').toLowerCase();
  const reasons = [];
  const weight = (source && typeof source === 'object' && source.weight) || 1;
  let score = weight * 10;

  const bounty = extractBounty(`${issue.title || ''}\n${issue.body || ''}`);
  if (bounty) {
    score += Math.min(30, 8 + Math.log10(bounty) * 8);
    reasons.push(`bounty ~$${bounty}`);
  }
  if (/bounty/.test(labelText)) { score += 8; reasons.push('bounty label'); }
  if (/hackathon/.test(text)) { score += 8; reasons.push('hackathon mention'); }

  const matched = [];
  for (const skill of profile.skills) {
    const s = skill.toLowerCase();
    if (text.includes(s) || labelText.includes(s)) matched.push(skill);
  }
  const uniq = [...new Set(matched)];
  if (uniq.length) {
    score += Math.min(18, uniq.length * 3);
    reasons.push(`skills: ${uniq.slice(0, 5).join(', ')}`);
  }

  const ageH = (now - new Date(issue.created_at).getTime()) / 3600000;
  if (ageH <= 24) { score += 8; reasons.push('new today'); }
  else if (ageH <= 48) { score += 4; reasons.push('new this week'); }

  const comments = issue.comments || 0;
  if (comments === 0) { score += 6; reasons.push('no competition yet'); }
  else if (comments <= 3) { score += 3; reasons.push('low competition'); }

  if (/good first issue|help wanted|bounty/i.test(labelText)) score += 3;

  return { score: Math.round(score * 10) / 10, bounty, reasons, labels: labels.map((l) => ({ name: l.name, color: l.color || '888888' })) };
}

// --- Scan ------------------------------------------------------------------

function ymd(d) { return d.toISOString().slice(0, 10); }

function digestToMarkdown(digest) {
  const lines = [];
  lines.push(`# 🎄 Sleigh Scout digest — ${digest.date}`);
  lines.push('');
  lines.push(`_Generated ${digest.generatedAt} · ${digest.stats.unique} unique issues found · top ${digest.items.length} shown · GitHub via Sprites connector_`);
  lines.push('');
  if (!digest.items.length) {
    lines.push('No fresh matches this run. Check back tomorrow.');
    return lines.join('\n') + '\n';
  }
  digest.items.forEach((it, i) => {
    const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `${i + 1}.`;
    lines.push(`## ${medal} [${it.title}](${it.url})`);
    lines.push(`- **Repo:** [${it.repo}](${it.url.replace(/\/issues\/\d+$/, '')}) · **#${it.number}** · score **${it.score}** · ${it.comments} comments`);
    lines.push(`- **Matched by:** ${it.source}${it.bounty ? ` · 💰 ~$${it.bounty}` : ''}`);
    lines.push(`- **Why:** ${it.reasons.join('; ')}`);
    lines.push(`- **Labels:** ${it.labels.length ? it.labels.map((l) => l.name).join(', ') : 'none'}`);
    lines.push('');
  });
  lines.push('---');
  lines.push('_Sleigh Scout runs on a Fly.io Sprite. It holds no GitHub token; every API call goes through the Sprites connector gateway._');
  return lines.join('\n') + '\n';
}

let scanning = null;

async function scan({ publish = true } = {}) {
  if (scanning) return scanning;
  scanning = (async () => {
    const profile = loadProfile();
    const state = loadState();
    const gateway = await getGateway();
    const now = Date.now();
    const nowDate = new Date(now);
    const since = ymd(new Date(now - (profile.lookbackHours || 72) * 3600000));

    const results = [];
    const errors = [];
    let rawTotal = 0;

    for (const source of profile.search) {
      const q = source.q.replace('{since}', since);
      const endpoint = `/search/issues?q=${encodeURIComponent(q)}&sort=created&order=desc&per_page=${profile.maxPerQuery || 20}`;
      try {
        const data = await gh(gateway, endpoint);
        const items = (data && data.items) || [];
        rawTotal += items.length;
        for (const issue of items) {
          if (issue.pull_request) continue;
          // Never feed Sleigh Scout's own digest issues back into the digest.
          if (profile.publishRepo && (
            String(issue.repository_url || '').endsWith(`/repos/${profile.publishRepo}`) ||
            String(issue.html_url || '').startsWith(`https://github.com/${profile.publishRepo}/`)
          )) continue;
          results.push({ issue, source });
        }
      } catch (e) {
        errors.push({ source: source.label, message: e.message, status: e.status || null });
      }
    }

    const seenInRun = new Map();
    for (const r of results) {
      const key = `${r.issue.repository_url || ''}#${r.issue.number}`;
      const scored = scoreItem(r.issue, r.source, profile, now);
      const prev = seenInRun.get(key);
      if (!prev || scored.score > prev.score) {
        const repo = (r.issue.repository_url || '').replace('https://api.github.com/repos/', '');
        seenInRun.set(key, {
          id: key,
          title: r.issue.title,
          url: r.issue.html_url,
          repo,
          number: r.issue.number,
          comments: r.issue.comments || 0,
          createdAt: r.issue.created_at,
          updatedAt: r.issue.updated_at,
          labels: scored.labels,
          bounty: scored.bounty,
          score: scored.score,
          reasons: scored.reasons,
          source: r.source.label,
          isNew: !state.seen[key],
        });
      }
    }

    // Prefer issues Brij has not seen yet, but keep the best overall if few are new.
    const all = [...seenInRun.values()].sort((a, b) => b.score - a.score || new Date(b.createdAt) - new Date(a.createdAt));
    const fresh = all.filter((x) => x.isNew);
    const max = profile.maxItems || 12;
    const picked = (fresh.length >= 5 ? fresh : all).slice(0, max);

    const date = ymd(nowDate);
    const digest = {
      date,
      generatedAt: new Date(now).toISOString(),
      lookbackHours: profile.lookbackHours || 72,
      items: picked,
      stats: {
        queries: profile.search.length,
        raw: rawTotal,
        unique: all.length,
        fresh: fresh.length,
        kept: picked.length,
        errors: errors.length,
      },
      errors,
      connector: { provider: 'github', gatewayHost: (() => { try { return new URL(gateway.base).host; } catch { return 'sprites-gateway'; } })() },
      publishedIssueUrl: null,
    };

    // Remember everything we saw so future runs can call out what is new.
    for (const x of all) state.seen[x.id] = state.seen[x.id] || new Date(now).toISOString();
    // Keep state small: drop ids older than 30 days.
    const cutoff = now - 30 * 86400000;
    for (const [k, v] of Object.entries(state.seen)) if (new Date(v).getTime() < cutoff) delete state.seen[k];

    const md = digestToMarkdown(digest);

    // Publish the digest as a GitHub issue in Brij's own repo (write through the same connector).
    if (publish && profile.publishIssue && profile.publishRepo && !state.published[date]) {
      try {
        const created = await gh(gateway, `/repos/${profile.publishRepo}/issues`, {
          method: 'POST',
          body: { title: `🎄 Sleigh Scout digest — ${date}`, body: md },
        });
        if (created && created.html_url) {
          digest.publishedIssueUrl = created.html_url;
          state.published[date] = created.html_url;
        }
      } catch (e) {
        digest.errors.push({ source: 'publish issue', message: e.message, status: e.status || null });
      }
    } else if (state.published[date]) {
      digest.publishedIssueUrl = state.published[date];
    }

    state.lastDigest = digest;
    saveState(state);
    ensureDirs();
    fs.writeFileSync(path.join(DIGEST_DIR, `${date}.md`), digestToMarkdown({ ...digest, publishedIssueUrl: digest.publishedIssueUrl }));
    fs.writeFileSync(path.join(DIGEST_DIR, 'latest.md'), digestToMarkdown(digest));
    return digest;
  })();
  try {
    return await scanning;
  } finally {
    scanning = null;
  }
}

function latestDigest() {
  const state = loadState();
  if (state.lastDigest) return state.lastDigest;
  try {
    return null;
  } catch {
    return null;
  }
}

module.exports = {
  DATA_DIR,
  DIGEST_DIR,
  loadProfile,
  loadState,
  saveState,
  getGateway,
  resolveGateway,
  gh,
  scan,
  latestDigest,
  digestToMarkdown,
  scoreItem,
  extractBounty,
};
