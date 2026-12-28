# 🎄 Sleigh Scout — Hackathon & Bounty Scout

**A personal agent for Brij Bhushan Chaubey ([@brijbuilds](https://github.com/brijbuilds)) that runs on a Fly.io Sprite and uses the Sprites GitHub connector.**

Sleigh Scout watches GitHub for fresh **good-first-issues, bounties, paid gigs and hackathons**. It scores every issue against Brij's skills (JavaScript, TypeScript, Python, React, Next.js, AI agents, MCP, Fly.io, …), dedupes them, and serves one short daily digest:

- 🧶 **Ugly Sweater dashboard** on the Sprite's public URL (knit patterns, blinking lights, falling snow, Comic Sans — deliberately tacky, deliberately readable).
- 📜 **Markdown digest** at `/digest.md` and saved to the Sprite's durable disk at `~/.sleigh-scout/digests/`.
- 📮 **GitHub issue digest** posted automatically to `brijbuilds/hackmas-scout`, so the digest also lands in Brij's GitHub notifications — a persistent inbox he already checks.

Built for **Fly.io Hack-mas 2026** (Dec 26, 2026 – Jan 1, 2027).

---

## Live demo

| What | Link |
| --- | --- |
| 🧶 Ugly Sweater dashboard (public Sprite URL) | https://scout--sleigh-scout--default--captain-america-173.sprites.app/ |
| 📜 Latest digest (Markdown) | https://scout--sleigh-scout--default--captain-america-173.sprites.app/digest.md |
| 🧾 Latest digest (JSON) | https://scout--sleigh-scout--default--captain-america-173.sprites.app/api/digest |
| 📮 Daily digest as GitHub issues | https://github.com/brijbuilds/hackmas-scout/issues |
| 🛷 The Sprite itself | https://sleigh-scout-caoyk.sprites.app |

![Sleigh Scout Ugly Sweater dashboard](screenshots/dashboard.png)

> The screenshot above is the real dashboard running on the Sprite.

---

## Why it fits Hack-mas

| Hack-mas rule | How Sleigh Scout meets it |
| --- | --- |
| Runs on a Fly.io Sprite | `server.js` runs as a Sprite **service** on port 8080. Files, state and digests live on the Sprite's durable disk. It sleeps when idle and wakes on a request; on wake it catches up on the daily scan if one is due. |
| Uses at least one Sprites connector | **GitHub connector** is used for every API call: the 5 issue searches (read) and posting the digest issue (write). |
| Key stays off the Sprite | The repo has **zero tokens**. The Sprite resolves the gateway URL with `sprite-env connectors find github` and calls `https://api.sprites.dev/v1/gateway/github/<connection_id>/<path>` with no `Authorization` header. Fly's gateway attaches the stored OAuth token. |

---

## How it works (short version)

```
Sprite service (node src/server.js :8080)
   ├── GET  /              Ugly Sweater dashboard
   ├── POST /api/refresh   scan now
   ├── GET  /digest.md     latest digest as Markdown
   └── GET  /api/digest    latest digest as JSON
            │
            ▼
   src/scout.js  ──►  sprite-env connectors find github
            │           (gets gateway_base_url, no token)
            ▼
   Fly.io Sprites gateway ──► api.github.com
            │
            ├─ GET  /search/issues   (good first issue, bounty, hackathon, paid, help wanted)
            ├─ score: bounty $ + skills + age + low comment count + label
            └─ POST /repos/brijbuilds/hackmas-scout/issues  (daily digest)
```

Full details, scoring rules and failure handling: [ARCHITECTURE.md](ARCHITECTURE.md).

---

## Setup on a Fly.io Sprite (from zero)

1. **Fly.io account + CLI**
   ```sh
   curl -L https://fly.io/install.sh | sh -s -- --setup-path
   export PATH="$HOME/.fly/bin:$PATH"
   fly auth login
   ```
2. **GitHub Sprites connector** (dashboard): open your organization → **Sprites → Connectors → Add connector → GitHub**, approve OAuth, then in **Sprite access** allow the Sprite (prefix `sleigh-scout` or allow all). Save.
3. **Create the Sprite and deploy**
   ```sh
   git clone https://github.com/brijbuilds/hackmas-scout.git
   cd hackmas-scout
   ./scripts/deploy-sprite.sh sleigh-scout
   ```
   Or step by step:
   ```sh
   fly sprites create --skip-console sleigh-scout
   fly sprites use sleigh-scout
   tar --exclude=.git --exclude=screenshots -cf - . | fly sprites exec -- bash -c "mkdir -p /home/sprite/sleigh-scout && tar -xf - -C /home/sprite/sleigh-scout"
   fly sprites exec -- sprite-env services create scout --restart always --http-port 8080 -- /bin/sh -lc 'cd /home/sprite/sleigh-scout && exec node src/server.js'
   fly sprites config update --url-auth public --public-service scout
   fly sprites info        # prints the Sprite URL; the service URL is scout--sleigh-scout--default--<org>.sprites.app
   ```
4. **Prove the connector from inside the Sprite**
   ```sh
   fly sprites exec -- bash -c 'cd /home/sprite/sleigh-scout && sprite-env connectors find github'
   fly sprites exec -- bash -c 'cd /home/sprite/sleigh-scout && node src/scan.js'
   ```
5. Open the Sprite URL. The dashboard shows the live digest. Press **Run scan now** to refresh.

---

## Run locally (for development)

No dependencies. Node 18+.

```sh
npm run check                 # syntax check
SCOUT_GATEWAY_BASE="https://api.sprites.dev/v1/gateway/github/<connection_id>" npm run scan
SCOUT_GATEWAY_BASE="..." npm start   # http://localhost:8080
```

The gateway only accepts calls from inside a Sprite in your Fly.io organization, so a local run needs a gateway URL and a network path into the Sprite (for example `fly sprites proxy 8080:8080`).

---

## Tune it

Everything lives in [`profile.json`](profile.json):

- `skills` — keywords that boost an issue's score.
- `search` — GitHub search queries. `{since}` is replaced with `now − lookbackHours`.
- `lookbackHours`, `maxPerQuery`, `maxItems`.
- `publishIssue` / `publishRepo` — set `publishIssue` to `false` to skip posting the digest issue.

The daily scan runs once per UTC day after `SCOUT_HOUR_UTC` (default `3` = 08:30 IST), while the Sprite is awake. The scheduler checks at every wake and every 15 minutes, so a Sprite that was asleep catches up on its next request.

---

## API

| Method | Path | Returns |
| --- | --- | --- |
| `GET` | `/` | Ugly Sweater dashboard |
| `GET` | `/digest.md` | Latest digest, Markdown |
| `GET` | `/api/digest` | Latest digest, JSON |
| `GET` | `/api/status` | Connector status, last digest date |
| `POST` | `/api/refresh` | Runs a scan now and returns the digest |
| `GET` | `/healthz` | `{ "ok": true }` |

---

## Demo notes (for the short video / post)

1. Open the public Sprite URL. Point at the green pill: **GitHub connector ON**.
2. Show the top pick card: score, bounty amount, why it matched, labels.
3. Press **Run scan now**. The banner confirms the scan, the page reloads with fresh items.
4. Show the digest issue created in `brijbuilds/hackmas-scout/issues` — same scan, write path through the same connector.
5. Show `fly sprites exec -- sprite-env connectors list` / the connector page in the Fly dashboard. Say the line: *"No GitHub token exists on this Sprite. Every call goes through the Sprites gateway."*
6. Show `~/.sleigh-scout/digests/` on the durable disk, and the daily schedule after 03:00 UTC.

---

## Repo map

| Path | What |
| --- | --- |
| `src/scout.js` | Gateway discovery, GitHub calls, scoring, digest, state, issue publishing |
| `src/server.js` | HTTP server and daily scheduler |
| `src/ui.js` | Ugly Sweater dashboard |
| `src/scan.js` | One-shot CLI scan |
| `profile.json` | Brij's skills, queries and settings |
| `scripts/deploy-sprite.sh` | Deploy to a Sprite in one command |
| `ARCHITECTURE.md` | Architecture note |
| `screenshots/` | Real screenshots from the Sprite |

## License

MIT © 2026 Brij Bhushan Chaubey
