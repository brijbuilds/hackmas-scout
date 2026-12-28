'use strict';
// The Ugly Sweater dashboard: knit patterns, blinking lights, falling snow, Comic Sans.
// Deliberately tacky. Deliberately readable.

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function timeAgo(iso) {
  const h = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 3600000));
  if (h < 1) return 'just now';
  if (h < 24) return `${h}h ago`;
  return `${Math.round(h / 24)}d ago`;
}

function sweaterBadge(label) {
  const palette = ['#ff2d55', '#ffcc00', '#00e5a0', '#23d5ff', '#ff7a00', '#c46bff'];
  let hash = 0;
  for (const ch of label) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  const bg = palette[hash % palette.length];
  return `<span class="badge" style="background:${bg}">${esc(label)}</span>`;
}

function renderDashboard({ digest, status, profile }) {
  const items = digest ? digest.items : [];
  const st = status || {};
  const conn = st.connector || {};
  const connectorOn = Boolean(conn.connected);
  const errors = (digest && digest.errors) || [];

  const cards = items.map((it, i) => {
    const medal = i === 0 ? '🏆 TOP PICK' : i === 1 ? '🥈 RUNNER-UP' : i === 2 ? '🥉 THIRD' : `#${i + 1}`;
    return `
    <article class="card ${i === 0 ? 'top' : ''}" style="--tilt:${(i % 2 ? 1 : -1) * (0.35 + (i % 3) * 0.2)}deg">
      <div class="ribbon">${medal}</div>
      <div class="cardhead">
        <span class="score" title="Sleigh Scout score">${esc(it.score)}</span>
        <div>
          <h3><a href="${esc(it.url)}" target="_blank" rel="noopener">${esc(it.title)}</a></h3>
          <p class="repo">📦 ${esc(it.repo)} · #${esc(it.number)} · 💬 ${esc(it.comments)} comments · 🕒 ${esc(timeAgo(it.createdAt))}${it.isNew ? ' · <b class="new">NEW!</b>' : ''}</p>
        </div>
      </div>
      <p class="why">${esc(it.source)}${it.bounty ? ` · 💰 <b>~$${esc(it.bounty)} bounty</b>` : ''}<br>${it.reasons.map(esc).join(' · ')}</p>
      <div class="labels">${(it.labels || []).map((l) => sweaterBadge(l.name)).join('')}</div>
      <a class="grab" href="${esc(it.url)}" target="_blank" rel="noopener">🎁 Grab this one</a>
    </article>`;
  }).join('\n');

  const snow = Array.from({ length: 28 }, (_, i) => {
    const left = (i * 37) % 100;
    const delay = ((i * 13) % 100) / 10;
    const dur = 7 + ((i * 7) % 9);
    const size = 10 + ((i * 5) % 14);
    const glyph = ['❄', '❅', '❆', '☃', '🎁', '🦌', '⭐'][i % 7];
    return `<span class="flake" style="left:${left}%;animation-delay:-${delay}s;animation-duration:${dur}s;font-size:${size}px">${glyph}</span>`;
  }).join('');

  const lights = Array.from({ length: 22 }, (_, i) =>
    `<span class="bulb" style="background:${['#ff2d55', '#ffcc00', '#00e5a0', '#23d5ff', '#ff7a00', '#c46bff'][i % 6]};animation-delay:-${(i % 6) * 0.35}s"></span>`
  ).join('');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>🎄 Sleigh Scout — Hackathon & Bounty Scout</title>
<meta name="description" content="Sleigh Scout: a personal hackathon and bounty scout running on a Fly.io Sprite with the GitHub Sprites connector.">
<style>
  :root { --xmas:#0b3d2e; --red:#c8102e; --cream:#fff7e0; --gold:#ffcc00; }
  * { box-sizing: border-box; }
  html, body { margin:0; padding:0; }
  body {
    font-family: "Comic Sans MS", "Comic Sans", "Chalkboard SE", "Marker Felt", cursive, sans-serif;
    color: var(--cream);
    background-color:#0b3d2e;
    background-image:
      repeating-linear-gradient(45deg, rgba(255,255,255,.06) 0 10px, transparent 10px 20px),
      repeating-linear-gradient(-45deg, rgba(200,16,46,.35) 0 14px, transparent 14px 28px),
      radial-gradient(circle at 50% 0%, #145c43 0%, #0b3d2e 55%, #061f17 100%);
    min-height: 100vh;
    overflow-x: hidden;
  }
  .flake { position: fixed; top: -40px; color: #fff; pointer-events: none; animation-name: fall; animation-timing-function: linear; animation-iteration-count: infinite; opacity:.85; z-index: 0; text-shadow: 0 0 8px #9ff; }
  @keyframes fall { to { transform: translateY(110vh) rotate(360deg); } }
  @media (prefers-reduced-motion: reduce) { .flake, .bulb { animation: none !important; } }
  .lights { display:flex; justify-content:center; gap: 10px; padding: 10px 8px 0; position: relative; z-index: 2; flex-wrap: wrap; border-top: 6px dashed var(--red); margin-top: 6px; }
  .bulb { width: 14px; height: 22px; border-radius: 50% 50% 45% 45%; display:inline-block; animation: blink 1.4s infinite alternate; box-shadow: 0 0 12px currentColor; }
  @keyframes blink { from { opacity: 1; filter: brightness(1.35);} to { opacity: .35; filter: brightness(.7);} }
  .wrap { position: relative; z-index: 1; max-width: 1080px; margin: 0 auto; padding: 14px 18px 60px; }
  header.hero { text-align:center; padding: 22px 12px 10px; }
  h1 { font-size: clamp(2rem, 6vw, 3.6rem); margin: 6px 0 4px; color: var(--gold); text-shadow: 3px 3px 0 var(--red), 6px 6px 0 #000, 0 0 22px rgba(255,204,0,.55); letter-spacing: 1px; }
  .sub { font-size: 1.05rem; background: var(--red); display:inline-block; padding: 6px 16px; border-radius: 999px; border: 3px dashed var(--cream); transform: rotate(-1.5deg); box-shadow: 4px 4px 0 #000; }
  .sub2 { margin-top: 10px; font-size: .92rem; color: #d9ffe9; }
  .statusrow { display:flex; flex-wrap:wrap; gap:10px; justify-content:center; margin: 16px 0 8px; }
  .pill { padding: 7px 14px; border-radius: 999px; font-size: .86rem; font-weight: bold; border: 3px solid #000; box-shadow: 3px 3px 0 #000; background:#1c6b4f; color:#fff; }
  .pill.on { background:#00873e; } .pill.off { background:#b3001b; } .pill.warn { background:#c77700; }
  .toolbar { display:flex; flex-wrap:wrap; gap:10px; justify-content:center; margin: 14px 0 6px; }
  button, a.btn { font-family: inherit; font-weight: bold; font-size: .95rem; padding: 11px 20px; border-radius: 14px; border: 3px solid #000; cursor: pointer; box-shadow: 4px 4px 0 #000; text-decoration:none; color:#000; background: var(--gold); transition: transform .08s; }
  button:hover, a.btn:hover { transform: translate(-2px,-2px) rotate(-1deg); }
  button:active { transform: translate(2px,2px); box-shadow: 1px 1px 0 #000; }
  button:disabled { opacity:.6; cursor: wait; }
  a.btn.red { background:#ff5a6e; color:#fff; }
  #banner { margin: 12px auto 0; max-width: 720px; padding: 10px 16px; border-radius: 12px; display:none; font-weight:bold; border:3px solid #000; box-shadow: 4px 4px 0 #000; }
  #banner.ok { display:block; background:#b8ffd0; color:#053b1f; }
  #banner.err { display:block; background:#ffd0d6; color:#6b0010; }
  .divider { text-align:center; font-size: 1.4rem; letter-spacing: 8px; margin: 18px 0 6px; color: var(--gold); text-shadow: 2px 2px 0 #000; }
  .meta { text-align:center; font-size: .88rem; color:#c9f7dc; margin-bottom: 14px; }
  .grid { display:grid; grid-template-columns: repeat(auto-fill, minmax(310px, 1fr)); gap: 22px; margin-top: 14px; }
  .card { position: relative; background: var(--cream); color:#1a1a1a; border: 4px solid #000; border-radius: 16px; padding: 20px 16px 16px; box-shadow: 7px 7px 0 #000; transform: rotate(var(--tilt, 0deg)); transition: transform .15s; }
  .card:hover { transform: rotate(0deg) scale(1.02); z-index: 3; }
  .card.top { background: linear-gradient(160deg, #fff8d6, #ffe9a8); border-color: var(--red); box-shadow: 8px 8px 0 var(--red); }
  .card::before { content:""; position:absolute; inset: 6px; border: 3px dotted var(--red); border-radius: 10px; pointer-events:none; opacity:.55; }
  .ribbon { display:inline-block; background: var(--red); color:#fff; font-weight:bold; font-size:.78rem; letter-spacing:1px; padding: 2px 10px; border-radius: 6px; border: 2px solid #000; margin-bottom: 10px; }
  .card.top .ribbon { background: #00873e; animation: pulse 1s infinite alternate; }
  @keyframes pulse { from { transform: scale(1); } to { transform: scale(1.07); } }
  .cardhead { display:flex; gap: 10px; align-items:flex-start; }
  .score { flex: 0 0 auto; min-width: 48px; text-align:center; font-size: 1.05rem; font-weight:bold; background:#0b3d2e; color:var(--gold); border: 3px solid #000; border-radius: 50%; width: 48px; height: 48px; line-height: 42px; box-shadow: 2px 2px 0 #000; }
  .card h3 { margin: 0 0 4px; font-size: 1.05rem; line-height: 1.25; }
  .card h3 a { color:#a1001c; text-decoration: underline wavy #ffcc00; }
  .repo { margin: 0; font-size: .8rem; color:#444; }
  .new { color:#00873e; }
  .why { font-size: .84rem; margin: 10px 0 8px; color:#222; line-height: 1.4; }
  .labels { display:flex; flex-wrap:wrap; gap: 6px; margin-bottom: 12px; min-height: 6px; }
  .badge { font-size: .7rem; font-weight:bold; padding: 2px 8px; border-radius: 999px; border: 2px solid #000; color:#000; }
  .grab { display:inline-block; background:#0b3d2e; color:#fff; text-decoration:none; font-size: .86rem; padding: 6px 14px; border-radius: 10px; border: 3px solid #000; box-shadow: 3px 3px 0 #000; }
  .grab:hover { background: var(--red); }
  .empty { text-align:center; background: rgba(0,0,0,.35); border: 4px dashed var(--gold); border-radius: 18px; padding: 34px 18px; margin-top: 18px; font-size: 1.05rem; }
  .note { background: rgba(0,0,0,.35); border: 3px solid var(--gold); border-radius: 14px; padding: 12px 16px; margin-top: 18px; font-size: .86rem; line-height: 1.5; }
  .note code { background:#000; color:#9ff; padding: 1px 6px; border-radius: 5px; }
  footer { text-align:center; margin-top: 30px; font-size: .85rem; color:#bfeed4; }
  footer b { color: var(--gold); }
</style>
</head>
<body>
${snow}
<div class="lights">${lights}</div>
<div class="wrap">
  <header class="hero">
    <div style="font-size:2.2rem">🎅🛷🔍</div>
    <h1>SLEIGH SCOUT</h1>
    <div class="sub">🎄 Hackathon &amp; Bounty Scout • Ugly Sweater Edition 🧶</div>
    <p class="sub2">Watches GitHub for fresh good-first-issues, bounties, paid gigs and hackathons. Scores them against <b>${esc(profile.name)}</b>'s skills. Serves one tidy digest.</p>
    <div class="statusrow">
      <span class="pill ${connectorOn ? 'on' : 'off'}">${connectorOn ? '🟢 GitHub connector ON' : '🔴 GitHub connector not connected'}</span>
      <span class="pill">🧦 Running on a Fly.io Sprite</span>
      <span class="pill ${digest ? 'on' : 'warn'}">${digest ? `📬 Digest: ${esc(digest.date)}` : '⏳ No digest yet'}</span>
      <span class="pill">⏰ Daily scan ~${String(st.nextDailyScanUtcHour ?? 3).padStart(2, '0')}:00 UTC</span>
    </div>
    <div class="toolbar">
      <button id="scanBtn" onclick="runScan()">🔔 Run scan now</button>
      <a class="btn" href="/digest.md" target="_blank" rel="noopener">📜 Digest Markdown</a>
      <a class="btn red" href="/api/digest" target="_blank" rel="noopener">🧾 Digest JSON</a>
    </div>
    <div id="banner" role="status" aria-live="polite"></div>
  </header>

  ${digest ? `
  <div class="divider">✦ ✦ ✦</div>
  <p class="meta">
    Generated <b>${esc(new Date(digest.generatedAt).toUTCString())}</b> ·
    looked back ${esc(digest.lookbackHours)}h ·
    ${esc(digest.stats.raw)} GitHub hits → ${esc(digest.stats.unique)} unique issues (${esc(digest.stats.fresh)} new) → top ${esc(digest.items.length)} below
    ${digest.publishedIssueUrl ? ` · <a style="color:#ffcc00" href="${esc(digest.publishedIssueUrl)}" target="_blank" rel="noopener">📮 Also posted as a GitHub issue</a>` : ''}
  </p>
  ${errors.length ? `<div class="note">⚠️ Some queries had trouble: ${errors.map((e) => `<code>${esc(e.source)}: ${esc(e.message)}</code>`).join(' ')}</div>` : ''}
  ` : ''}

  ${items.length ? `<main class="grid">${cards}</main>` : digest ? `
    <div class="empty">🕯️ No fresh matches this run.<br>Press <b>Run scan now</b> a bit later, or widen <code>profile.json</code>.</div>` : `
    <div class="empty">⛄ Sleigh Scout is warming up.<br>No digest yet — press <b>Run scan now</b>.</div>`}

  <div class="note">
    🧑‍🎄 <b>How it works:</b> Sleigh Scout runs as a service on this Fly.io Sprite. It calls the GitHub API through the Sprites connector gateway
    (<code>${esc(connectorOn ? conn.host || 'sprites gateway' : 'gateway')}</code>). No GitHub token is stored on the Sprite.
    Each daily digest is saved to <code>~/.sleigh-scout/digests/</code> and posted as an issue in <code>${esc(profile.publishRepo || 'your repo')}</code>.
  </div>

  <footer>
    Made for <b>Fly.io Hack-mas 2026</b> by <b>@${esc(profile.handle)}</b> · 🎁 Keep the sweater, take the bounty.
  </footer>
</div>
<script>
async function runScan() {
  const btn = document.getElementById('scanBtn');
  const banner = document.getElementById('banner');
  btn.disabled = true; btn.textContent = '🔔 Ringing the bells...';
  banner.className = ''; banner.textContent = '';
  try {
    const res = await fetch('/api/refresh', { method: 'POST' });
    const data = await res.json();
    if (data.ok) {
      banner.className = 'ok';
      banner.textContent = '🎉 Scan done! ' + data.digest.items.length + ' picks. Reloading...';
      setTimeout(() => location.reload(), 700);
    } else {
      banner.className = 'err';
      banner.textContent = '😬 Scan failed: ' + (data.error || 'unknown error') + (data.setupUrl ? ' — setup: ' + data.setupUrl : '');
      btn.disabled = false; btn.textContent = '🔔 Run scan now';
    }
  } catch (e) {
    banner.className = 'err'; banner.textContent = '😬 Network error: ' + e.message;
    btn.disabled = false; btn.textContent = '🔔 Run scan now';
  }
}
</script>
</body>
</html>`;
}

module.exports = { renderDashboard };
