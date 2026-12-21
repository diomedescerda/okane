# okane

Personal finance tracker: expenses and income from your bank accounts, spending
by category, and AI insights — on the web and on iPhone.

> Status: **accounting core + classification**. Auth, accounts, transactions,
> categories, Colombian banks, CSV/OFX statement import, a rules engine and
> rule/AI auto-categorization (background jobs worker + OpenAI-compatible AI
> client) are in place; AI insights and the iOS app are next (see the roadmap
> below).

## Stack

| Piece      | Choice                                                                 |
| ---------- | ---------------------------------------------------------------------- |
| API        | Go 1.27, chi, pgx, Postgres 17, goose migrations (embedded in the binary) |
| Web        | React 19 + Vite + Tailwind CSS 4 + TanStack Query                      |
| iOS        | SwiftUI app talking to the same API (planned)                          |
| Banks      | 19 Colombian banks/wallets built in; accounts attach to a bank connection. [Belvo](https://belvo.com) aggregation (paid) is a future option |
| AI         | OpenCode Inference (OpenAI-compatible) with your Console key           |
| Deployment | Docker Compose on a VPS: Postgres + API + Caddy (TLS) + daily backups  |

Money is stored as `numeric(20,4)` in Postgres and handled as decimals, never
floats. Amounts are in Colombian pesos (COP) by default.

## Layout

```
cmd/okane/                CLI entrypoint: serve, migrate, seed, version
internal/config/          Environment configuration
internal/db/              Pool, migrations (embedded SQL), integration test
internal/domain/          Core data model
internal/money/           Decimal money type (safe arithmetic + JSON)
internal/auth/            Passwords (argon2id), sessions, service, store
internal/finance/         Accounting service: accounts, transactions, import,
                          classification rules, AI reclassification
internal/httpapi/         Router, middleware, handlers
internal/ai/              OpenAI-compatible chat/client for categorization
internal/jobs/            Postgres-backed background queue (worker manager)
web/                      React SPA
deploy/                   Production compose, Dockerfiles, Caddyfile
```

## Quickstart (development)

Requirements: Go 1.27+, Node 24+, Docker (or any Postgres 17).

```sh
cp .env.example .env
make db-up          # start Postgres in Docker
make run            # API on :8080, applies migrations on startup

cd web && npm install && npm run dev   # web on :5173, proxies /api to :8080
```

Create an account from the web UI (the first sign-up), or with curl:

```sh
curl -X POST localhost:8080/api/v1/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"email":"me@example.com","password":"password123","name":"Me"}'
```

Or fill the app with a deterministic demo dataset:

```sh
make seed             # demo@okane.dev / demo1234, 2 accounts, ~6 months of COP transactions
```

The API returns a session token (for the iOS app) and sets an HttpOnly cookie
(for the web app).

## API

| Method | Path                        | Description                          |
| ------ | --------------------------- | ------------------------------------ |
| GET    | `/healthz`                  | Liveness                             |
| GET    | `/readyz`                   | Readiness (pings Postgres)           |
| POST   | `/api/v1/auth/register`     | Create account + session             |
| POST   | `/api/v1/auth/login`        | Sign in                              |
| POST   | `/api/v1/auth/logout`       | Revoke current session               |
| GET    | `/api/v1/auth/me`           | Current user                         |
| GET    | `/api/v1/accounts`          | List accounts with live balances     |
| POST   | `/api/v1/accounts`          | Create a manual account (optionally attach to a bank via `link_id`) |
| PATCH  | `/api/v1/accounts/{id}`     | Update account (`link_id: null` detaches it) |
| DELETE | `/api/v1/accounts/{id}`     | Delete account (cascades its transactions) |
| POST   | `/api/v1/accounts/{id}/imports` | Preview or commit a CSV/OFX statement (multipart `file`; add `commit=true` to import) |
| POST   | `/api/v1/accounts/{id}/reclassify` | Queue a background job that categorizes uncategorized transactions with AI (202 `{job_id}`; 503 when AI is not configured) |
| GET    | `/api/v1/categories`        | List system + user categories        |
| GET    | `/api/v1/institutions`      | List banks/wallets (`type`, `search`, `country`) |
| POST   | `/api/v1/institutions`      | Add a custom institution (name, color, emoji icon) |
| DELETE | `/api/v1/institutions/{id}` | Delete a custom institution (detaches its accounts) |
| GET    | `/api/v1/links`             | List bank connections                |
| POST   | `/api/v1/links`             | Connect to an institution (`institution_id`) |
| DELETE | `/api/v1/links/{id}`        | Remove a connection; its accounts are kept and detached |
| GET    | `/api/v1/transactions`      | List/filter (`account_id`, `category_id`, `direction`, `search`, `from`, `to`, `uncategorized`, `limit`, `offset`) |
| POST   | `/api/v1/transactions`      | Create transaction (amount is positive; direction sets sign) |
| PATCH  | `/api/v1/transactions/{id}` | Update transaction (`null` clears category/merchant/notes) |
| DELETE | `/api/v1/transactions/{id}` | Delete transaction                   |
| GET    | `/api/v1/rules`             | List classification rules (ordered by priority) |
| POST   | `/api/v1/rules`             | Create rule (`field` + `match_type` + `pattern` → `category_id`) |
| PATCH  | `/api/v1/rules/{id}`        | Update rule (toggle `enabled` or change priority) |
| DELETE | `/api/v1/rules/{id}`        | Delete rule                   |
| POST   | `/api/v1/ingest`            | Webhook for forwarded bank e-mails / SMS (`Authorization: Bearer <ingest token>`); see [docs/ingest.md](docs/ingest.md) |
| GET    | `/api/v1/inbox`             | Confirmation queue (`status=pending|confirmed|dismissed`) + pending count |
| GET    | `/api/v1/inbox/count`       | Pending count (badge)                |
| PATCH  | `/api/v1/inbox/{id}`        | Edit a pending item (account, category, amount, direction, date…) |
| POST   | `/api/v1/inbox/{id}/confirm` | Book it as a transaction (optional last edits in the body) |
| POST   | `/api/v1/inbox/{id}/dismiss` | Dismiss (`/restore` undoes)         |
| GET/POST/DELETE | `/api/v1/ingest-tokens` | Manage forwarder tokens (secret shown once) |
| GET    | `/api/v1/push/config`       | Whether push is enabled + the VAPID public key |
| POST   | `/api/v1/push/subscribe`    | Register this device (`PushSubscription.toJSON()`); `/unsubscribe`, `/status` take `{endpoint}` |
| POST   | `/api/v1/push/test`         | Send a test notification to all of your devices |
| GET    | `/api/v1/summary`           | Income/expenses/net/net worth + by category for a period |
| GET    | `/api/v1/summary/months`    | Monthly totals (`?months=6`, 1–24)   |

Authenticate with either `Authorization: Bearer <token>` (iOS) or the
`okane_session` cookie (web). State-changing cookie requests are protected by
an Origin check on top of `SameSite=Lax`.

## Configuration

All configuration is environment-based; see `.env.example` for the full list.
Highlights:

| Variable                      | Default                                             | Notes                              |
| ----------------------------- | --------------------------------------------------- | ---------------------------------- |
| `OKANE_DATABASE_URL`          | —                                                   | Required                           |
| `OKANE_APP_URL`               | `http://localhost:5173`                             | Web origin (CORS + CSRF origin)    |
| `OKANE_SESSION_TTL`           | `720h`                                              | Session lifetime                   |
| `OKANE_SESSION_COOKIE_SECURE` | `false`                                             | Set `true` behind HTTPS            |
| `OKANE_TIMEZONE`              | `America/Bogota`                                    | IANA timezone for month boundaries |
| `OKANE_PROXY_HOPS`            | `0` in dev, `1` in prod                             | Reverse proxies in front of the API (Caddy, Render). Picks the `X-Forwarded-For` entry the rate limiter treats as the client |
| `OKANE_BELVO_ENV`             | `sandbox`                                           | `sandbox` or `production`          |
| `OKANE_VAPID_PUBLIC_KEY` / `OKANE_VAPID_PRIVATE_KEY` | — | Web Push keys from `okane vapid`; enable notifications |
| `OKANE_VAPID_SUBJECT`         | `OKANE_APP_URL` when https                          | `mailto:` contact for push services |
| `OKANE_AI_BASE_URL`           | `https://opencode.ai/inference/openai/v1`           | OpenAI-compatible endpoint         |
| `OKANE_AI_API_KEY`            | —                                                   | OpenCode Console service key       |
| `OKANE_AI_MODEL`              | `glm-5.1`                                           | Model used for categorization      |

Set `OKANE_AI_API_KEY` to enable AI reclassification: commits of statement
imports enqueue a background job (Postgres-backed queue, `internal/jobs`) that
batches uncategorized transactions and asks the model to assign categories.
Rules run first at import time; AI fills only what rules missed. Without the
key the app stays rules-only.

## Rate limiting

Sign-in and sign-up are throttled in memory (per process, reset on restart):

| Endpoint         | Limit                                                        |
| ---------------- | ------------------------------------------------------------ |
| `auth/login`     | 20 attempts / 15 min per client address, and 10 / 15 min per account e-mail (a correct password clears the account counter) |
| `auth/register`  | 10 attempts / hour per client address                        |

Over the limit the API answers `429` with `Retry-After` and the error code
`rate_limited`. IPv6 clients are grouped by /64. The client address comes from
`X-Forwarded-For` counted from the right by `OKANE_PROXY_HOPS`, never from the
leftmost entry, which a client can forge. If every visitor seems to share one
address (everyone gets limited together), the proxy count is wrong: set
`OKANE_PROXY_HOPS` to the number of proxies in front of the API. A determined
attacker can still lock one account's sign-in for 15 minutes by guessing its
e-mail; that is the price of the per-account limit.

## Web branding and PWA

The web app uses the approved brush seal and `おかね` wordmark. Optimized assets
and install icons are committed in `web/public`; the original artwork is in
`web/branding`. To regenerate the exports with ImageMagick 7, run
`cd web && npm run brand:export`. Android maskable icons have separate safe-area
padding; the Apple touch icon is an opaque 180px export.

`cd web && npm run build` also creates a versioned service worker. Production
builds cache the public app shell for offline launch; account and authentication
API responses are never cached. Updates activate after existing app windows
close. Offline use shows a connection notice and requires reconnection to load
or save financial data. The development server does not register a worker.

## Testing

Run `cd web && npm test` for the connection-status regression tests (Node 24+).

```sh
make test        # unit tests
make db-up       # then, for the database integration test:
OKANE_DATABASE_URL="postgres://okane:okane@localhost:5432/okane?sslmode=disable" go test ./...
```

## Deployment

Two supported paths, both free-capable:

- **Managed (Render + Neon)**: single container with the web front end
  embedded — see [deploy/README.md](deploy/README.md) for the step-by-step
  runbook. Best for running the app without a server of your own.
- **VPS (Docker Compose + Caddy)**: full self-hosted stack with automatic TLS
  and nightly Postgres backups —
1. Point a DNS `A` record at the VPS.
2. Copy `deploy/.env.example` to `deploy/.env` and fill it in.
3. On the VPS:

```sh
docker compose -f deploy/compose.yaml --env-file deploy/.env up -d --build
```

Caddy provisions TLS automatically. For a local rehearsal, `OKANE_DOMAIN=localhost`
serves `https://localhost` with a self-signed certificate (curl needs `-k`).

A `backup` service writes a gzipped `pg_dump` to `deploy/backups/` every 24
hours and keeps 14 days.

Migrations run automatically when the API starts (protected by a Postgres
advisory lock, so it is safe to restart or scale).

## Roadmap

- [x] Foundation: repo, schema, migrations, config, auth, web shell, deploy
- [x] Accounts + transactions: CRUD, categories, dashboard (rules TBD)
- [x] Banks: Colombian institutions with logos, custom institutions, connections
  (adding an account to a bank, detaching accounts without losing data)
- [x] CSV/OFX import: parse bank statements, preview duplicates, commit into
  an account (works with manual accounts and bank connections)
- [x] Classification: rules engine (first match wins) + AI categorization
  fallback via a background jobs worker; user picks are never overwritten
- [ ] Belvo aggregation (production access is paid): link flow, sync worker,
  webhooks, dedupe
- [ ] AI: monthly digest, anomalies, Q&A over your data
  (categorization fallback is done)
- [ ] iOS: SwiftUI app (login, dashboard, transactions, bank linking)
- [ ] Budgets and recurring-charge detection
- [ ] Push notifications / weekly email digest

## Notes

- Bank aggregation through Belvo is paused: the sandbox is free (fake data),
  but production access is a paid B2B service. The zero-cost path for real bank
  data is downloading a CSV/OFX statement from your bank and importing it into
  an account; the provider seam in the schema stays ready for Belvo or another
  aggregator later.
- On Linux, if `docker` says permission denied, log out and back in (or use
  `newgrp docker`) after being added to the `docker` group.
