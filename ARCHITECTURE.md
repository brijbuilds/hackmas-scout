# Architecture — Sleigh Scout

Sleigh Scout is a personal hackathon and bounty scout for Brij Bhushan Chaubey. It lives on a Fly.io Sprite and calls GitHub only through the Sprites GitHub connector.

```
                 Fly.io Sprite (sleigh-scout)
   ┌──────────────────────────────────────────────────────────┐
   │  sprite-env service: scout                               │
   │  node src/server.js  :8080  ──► public Sprite URL / demo  │
   │      │                                                   │
   │      ├─ GET  /           Ugly Sweater dashboard           │
   │      ├─ POST /api/refresh  run a scan now                 │
   │      ├─ GET  /digest.md    latest digest as Markdown      │
   │      └─ GET  /api/digest   latest digest as JSON          │
   │      │                                                   │
   │      ▼                                                   │
   │  src/scout.js                                            │
   │   1. resolveGateway()                                    │
   │      sprite-env connectors find github --json            │
   │      → gateway_base_url  (no credential on the Sprite)   │
   │   2. GitHub search API via the gateway                   │
   │      GET  <gateway>/search/issues?q=...                  │
   │   3. score + dedupe (profile.json skills, bounty, age)   │
   │   4. write digest to ~/.sleigh-scout/digests/*.md        │
   │   5. POST <gateway>/repos/brijbuilds/hackmas-scout/issues│
   │      → digest also lands in his GitHub "inbox"           │
   └──────────────────────────────────────────────────────────┘
              │ gateway URL, no Authorization header
              ▼
   Fly.io Sprites gateway  (adds the stored GitHub OAuth token)
              │
              ▼
          api.github.com
```

## Why a connector matters here

A normal agent hard-codes a GitHub token on the machine. Anyone who can read the Sprite, or prompt-inject the agent, gets the token. Sleigh Scout never has it:

- The GitHub OAuth token is stored encrypted by Fly.io for the organization.
- Every request goes to `https://api.sprites.dev/v1/gateway/github/<connection_id>/<path>` (Sprites 1) or `http://sprite.internal/v1/gateway/...` (Sprites 2).
- The Sprites gateway identifies the calling Sprite and attaches the token.
- The access policy (deny-by-default) decides which Sprites can use the connector and which paths they can reach.

The repo contains no secrets. `grep -r "ghp_\|github_pat_\|token" .` returns only the word "token" in docs.

## Components

| File | Role |
| --- | --- |
| `src/scout.js` | Core library: gateway discovery, GitHub calls, scoring, digest generation, state, issue publishing. |
| `src/server.js` | Zero-dependency HTTP server on port 8080, routes, daily scheduler (runs after 03:00 UTC once per day). |
| `src/ui.js` | Server-rendered Ugly Sweater dashboard (inline CSS/SVG-free HTML, no build step). |
| `src/scan.js` | CLI one-shot scan: `npm run scan`. |
| `profile.json` | Brij's skills, search queries, lookback window, publish repo. Edit this to tune the scout. |

## Data flow of one scan

1. `resolveGateway()` asks the Sprite's own `sprite-env connectors find github` (or the internal gateway list) for the GitHub connector URL. If the connector is missing or restricted, the dashboard says so plainly and shows the setup link.
2. For each query in `profile.json`, it calls GitHub's `GET /search/issues` with `created:>YYYY-MM-DD`, `sort=created`, `per_page=20`.
3. Each issue gets a score:
   - query weight (bounty 1.5, paid gig 1.45, hackathon 1.3, help wanted 1.0, good first issue 1.0) × 10,
   - bounty amount found with regex (`$50 bounty`, `bounty: 200`, …): up to +30,
   - skill keyword matches from `profile.json`: up to +18,
   - age: +8 if under 24 h, +4 if under 48 h,
   - competition: +6 if 0 comments, +3 if ≤ 3 comments,
   - label bonus (+3).
4. Duplicates across queries collapse to the highest score. Issues already in `~/.sleigh-scout/state.json` are marked `isNew: false`.
5. Top items (preferring unseen ones when at least 5 exist) become the daily digest. It is saved as Markdown on the durable Sprite disk and posted as an issue in `brijbuilds/hackmas-scout`, so Brij also gets it in his GitHub notifications.
6. State lives in `~/.sleigh-scout/state.json` on the Sprite's durable root disk. It survives sleep and restart.

## Failure handling

- No connector / restricted connector / missing scope: scan returns a clear error, dashboard shows a red pill and the setup URL.
- One failing query does not stop the others; errors are listed in the digest.
- The Sprite sleeps when idle. The scheduler checks at every wake and every 15 minutes; once per UTC day after 03:00 UTC (08:30 IST) it runs the scan. A Sprite that stayed asleep catches up on its next wake.

## Notes on specs

- Sprites 1 gateway: `https://api.sprites.dev/v1/gateway/github/<connection_id>/<path>`.
- Sprites 2 gateway: `http://sprite.internal/v1/gateway/github/<connection_id>/<path>`.
- `resolveGateway()` supports both through `sprite-env connectors find github` and the in-Sprite `.../gateway/list` endpoint. `SCOUT_GATEWAY_BASE` can override it for local testing.
