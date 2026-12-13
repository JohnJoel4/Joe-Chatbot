<div align="center">

# JoeChatbot

**One secure chat app for GPT, Claude and Gemini. Bring your own API keys, switch models mid-conversation, and keep your history.**

![Next.js 16](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)
![React 19](https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Supabase-4169E1?logo=postgresql&logoColor=white)
![Tailwind CSS 4](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white)
![Vercel](https://img.shields.io/badge/deploy-Vercel-000000?logo=vercel&logoColor=white)
![CI](https://img.shields.io/badge/CI-GitHub_Actions-2088FF?logo=githubactions&logoColor=white)
![License](https://img.shields.io/badge/license-MIT-green)

<img src="docs/screenshots/chat-light.png" alt="JoeChatbot chat view with a model switch inside one conversation" width="900">

</div>

> **Status: live portfolio project.** Every feature below is implemented and covered by automated tests that run against a real PostgreSQL database and a real browser. Live replies from OpenAI, Anthropic and Gemini need your own API key; the test suite uses a built-in offline provider instead. See [Known limitations](#known-limitations).

## Contents

- [Why JoeChatbot](#why-joechatbot)
- [Screenshots](#screenshots)
- [Feature status](#feature-status)
- [Architecture](#architecture)
- [Security architecture](#security-architecture)
- [Testing and verification](#testing-and-verification)
- [Getting started](#getting-started)
- [Configuration](#configuration)
- [Deployment](#deployment)
- [API overview](#api-overview)
- [Repository layout](#repository-layout)
- [Engineering decisions](#engineering-decisions)
- [Known limitations](#known-limitations)

## Why JoeChatbot

People who use more than one AI model end up juggling several apps, several subscriptions and several copies of the same conversation. JoeChatbot puts OpenAI, Anthropic and Google Gemini behind one interface. You connect your own API keys once, pick any model from any connected provider, and switch in the middle of a conversation without losing context. Every reply is labelled with the provider and model that wrote it.

The project is also an exercise in handling other people's credentials properly. The priorities, in order, were:

1. **Key safety**: API keys are encrypted at rest, decrypted only on the server for the request that needs them, and never returned to the browser, written to logs or put in URLs.
2. **Isolation**: every query is scoped to the signed-in user, and the app connects to Postgres with a least-privilege role.
3. **Honest numbers**: token counts come from the providers; costs are labelled as estimates with the date of the price table.
4. **A product people would actually use**: streaming, stop, regenerate, edit and resend, search, export, light and dark themes, and a layout that works on a phone.

## Screenshots

All screenshots are captured from the running application with the built-in offline test provider ("Mock"), so the replies are canned test text rather than real model output.

### Desktop

<table>
<tr>
<td width="50%"><img src="docs/screenshots/chat-light.png" alt="Chat view"><br><sub><b>Chat.</b> Streamed replies with Markdown and syntax highlighting. Each reply carries a provider · model badge, latency and token counts. The second reply was produced after switching models mid-conversation.</sub></td>
<td width="50%"><img src="docs/screenshots/chat-dark.png" alt="Chat view in dark theme"><br><sub><b>Dark theme.</b> The theme follows the system by default; the choice is saved to your account and applied before first paint.</sub></td>
</tr>
<tr>
<td><img src="docs/screenshots/model-switch.png" alt="Model picker"><br><sub><b>Model switching.</b> Models from every connected provider in one picker, with a default model you can set per account.</sub></td>
<td><img src="docs/screenshots/providers-setup.png" alt="Guided API key setup"><br><sub><b>Guided key setup.</b> A plain-language explainer, step-by-step instructions per provider, and links to each provider's key and billing pages. Keys are validated before they are saved.</sub></td>
</tr>
<tr>
<td><img src="docs/screenshots/usage.png" alt="Usage page"><br><sub><b>Usage.</b> Requests, tokens and estimated cost by day, provider and model over 7, 30 or 90 days. Costs are clearly marked as estimates.</sub></td>
<td><img src="docs/screenshots/admin.png" alt="Admin dashboard"><br><sub><b>Admin dashboard.</b> Users, provider health, error codes, system health and security events. Aggregate metadata only: no keys and no conversation contents.</sub></td>
</tr>
<tr>
<td colspan="2" align="center"><img src="docs/screenshots/landing.png" alt="Landing page" width="60%"><br><sub><b>Landing page.</b> Start as a guest with no sign-up, or create an account. A guest's conversations and keys move to the account when they register.</sub></td>
</tr>
</table>

### Mobile

<table>
<tr>
<td width="33%"><img src="docs/screenshots/mobile-chat.png" alt="Mobile chat"><br><sub><b>Chat</b></sub></td>
<td width="33%"><img src="docs/screenshots/mobile-sidebar.png" alt="Mobile conversation drawer"><br><sub><b>Conversation drawer</b></sub></td>
<td width="33%"><img src="docs/screenshots/usage-dark.png" alt="Usage, dark theme"><br><sub><b>Usage, dark theme</b> (desktop)</sub></td>
</tr>
</table>

## Feature status

**Implemented** means built, covered by automated tests and exercised in a browser. **Partial** means usable with stated gaps.

### Providers and keys

| Feature | Status | Notes |
|---|---|---|
| Bring your own key for OpenAI, Anthropic and Gemini | Implemented | Add, validate, replace and remove; status shows valid, unverified or invalid with the last four characters only |
| Key validation | Implemented | The provider's model-list endpoint is called before saving. A rejected key is not stored; a network failure stores the key as "unverified" with a clear message |
| Encryption at rest | Implemented | AES-256-GCM, versioned keyring for rotation, per-user and per-provider authenticated data |
| Model lists and defaults | Implemented | Models come from the provider when the key validates, with a curated fallback list; default provider and model per account |
| Meaningful provider errors | Implemented | Invalid key, no credit, rate limited, model not found, overloaded, timeout and network errors each get a specific, actionable message |

### Chat

| Feature | Status | Notes |
|---|---|---|
| Streaming replies | Implemented | Newline-delimited JSON stream from the server; first byte waits for setup so errors return real status codes |
| Stop | Implemented | Stopping cancels the provider request on the server too, and the partial reply is saved and marked "stopped" |
| Regenerate, edit and resend | Implemented | Edit replaces the message and drops later turns; regenerate can use a different model |
| Copy, Markdown, code highlighting | Implemented | GitHub-flavoured Markdown, highlighted code blocks with a copy button |
| Loading, error and retry states | Implemented | Failed replies keep the error and offer retry |
| Provider and model label on each reply | Implemented | Plus latency and token counts |
| Switch models mid-conversation | Implemented | Full history is sent to the new model; context is preserved |
| Per-conversation system prompt and temperature | Implemented | |
| User memory | Implemented | Up to 50 facts you choose, added to the system prompt; can be turned off or cleared |

### Conversations and account

| Feature | Status | Notes |
|---|---|---|
| Sidebar: new, recent, search | Implemented | Search covers titles and message text, with a matching snippet |
| Automatic titles | Implemented | A short title is generated by the model after the first reply; the first message is used until then |
| Rename, archive, delete, export, reopen | Implemented | Export as Markdown or JSON |
| Guest mode | Implemented | No sign-up needed; registering upgrades the guest in place and keeps their data |
| Registered accounts and sessions | Implemented | Server-side sessions, sign out, change password (revokes other sessions) |
| Data export and account deletion | Implemented | Export everything except secrets as JSON; deletion is immediate and cascades |
| Light and dark themes, responsive layout | Implemented | Drawer navigation below 768 px |

### Operations

| Feature | Status | Notes |
|---|---|---|
| Usage and cost tracking | Implemented | Costs estimated from a dated price table; validations are excluded from totals |
| Admin dashboard | Implemented | Users (suspend and reactivate), usage, provider health, error codes, system health, security events |
| Rate limiting and abuse protection | Implemented | Postgres-backed limits on sign-in, registration, guest creation, chat and key validation; security event log with salted IP hashes |
| Scheduled cleanup | Implemented | Daily job removes expired sessions, old rate-limit windows and guests inactive for 30 days |
| Health endpoint | Implemented | `/api/health` checks the database |

## Architecture

```mermaid
flowchart LR
  B[Browser<br/>React 19 client] -- "same-origin JSON / NDJSON stream<br/>HttpOnly session cookie" --> R[Next.js route handlers<br/>Vercel Functions]
  R --> S[Services<br/>auth · credentials · chat · usage · admin]
  S --> DB[(PostgreSQL<br/>schema app)]
  S --> K[Keyring<br/>AES-256-GCM]
  S --> P{Provider adapters}
  P --> O[OpenAI<br/>Chat Completions]
  P --> A[Anthropic<br/>Messages]
  P --> G[Gemini<br/>streamGenerateContent]
  C[Vercel Cron] -- Bearer secret --> R
```

### Request flow for a chat turn

```mermaid
sequenceDiagram
  participant U as Browser
  participant API as /api/chat
  participant DB as Postgres
  participant P as Provider
  U->>API: POST message, provider, model
  API->>API: same-origin check, session, rate limit, validation
  API->>DB: load conversation (owned by user), decrypt key, save user message
  API->>P: stream request (key in header only)
  API-->>U: start event
  loop tokens
    P-->>API: delta
    API-->>U: delta
  end
  API->>DB: save reply, tokens, latency, usage record
  API-->>U: done (then title on first turn)
```

### Data model

| Table | Purpose |
|---|---|
| `users`, `sessions` | Accounts (guest or registered), roles, status; sessions stored as SHA-256 hashes of random tokens |
| `user_preferences` | Theme, default provider and model, memory switch |
| `provider_credentials` | Encrypted key, IV, auth tag, key version, hint, status, model list |
| `conversations`, `messages` | Titles, archive flag, system prompt, temperature; messages with provider, model, status, tokens, latency |
| `usage_records` | One row per chat, title or validation call, with estimated cost |
| `user_memories` | Facts the user asked the assistant to remember |
| `rate_limits`, `security_events` | Fixed-window counters and an audit trail |

All tables live in a dedicated `app` schema, outside Supabase's auto-generated Data API, and the app connects with a role that can only read and write those tables.

### Technology choices

| Area | Choice | Why |
|---|---|---|
| Framework | Next.js 16 App Router | One deployable for UI and API; streaming route handlers on Vercel's Node.js runtime |
| Database | PostgreSQL (Supabase in production) with `postgres.js` and plain SQL migrations | Explicit queries, no ORM magic around encrypted columns |
| Provider calls | Small `fetch`-based adapters with a shared SSE parser | No SDK lock-in; identical error mapping across providers |
| Validation | Zod 4 | Strict request schemas with readable error details |
| UI | Tailwind CSS 4, Lucide icons, react-markdown with highlight.js | Fast, accessible, consistent light and dark palettes |
| Tests | Vitest, Playwright | Integration tests call route handlers against real Postgres; browser tests drive the production build |

## Security architecture

| Control | Implementation |
|---|---|
| Key storage | AES-256-GCM with a random IV per key; authenticated data binds each ciphertext to its user and provider so rows cannot be swapped. Versioned keyring (`ENCRYPTION_KEYS=v1:…,v2:…`) supports rotation |
| Key exposure | Keys are only decrypted inside the request that calls the provider. Responses carry a four-character hint. Gemini keys go in the `x-goog-api-key` header, never the URL. Logs pass through a redactor and provider error text is scrubbed of anything key-shaped |
| Sessions | 32-byte random tokens, stored hashed; `__Host-` prefixed, `HttpOnly`, `Secure`, `SameSite=Lax` cookie; 30-day expiry; rotated on sign-in and registration |
| Passwords | scrypt with per-user salt; lockout after 5 failures for 15 minutes; timing equalisation for unknown emails |
| CSRF | Every state-changing request must come from the app's own origin |
| Authorization | Every query filters by the session's user id; other users' conversations return 404. Admin routes check the role on the server |
| Input | Zod schemas on every body and query; 256 KB body limit; message length limits |
| Abuse | Postgres-backed rate limits per user and per IP; security events stored with salted IP hashes, not raw addresses |
| Headers | Strict Content-Security-Policy (`connect-src 'self'`, `frame-ancestors 'none'`), HSTS, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, COOP |
| Database | Least-privilege runtime role; migrations run separately as the owner |

## Testing and verification

| Suite | Result |
|---|---|
| Unit (Vitest): encryption, SSE parsing, provider request shapes and error mapping, title helpers | 33 passed |
| Integration (Vitest, real PostgreSQL): auth, guest upgrade, lockout, CSRF, keys, chat streaming, stop, edit, regenerate, usage, export, deletion, admin, cross-user isolation | 35 passed |
| End to end (Playwright, production build, desktop and Pixel 7) | 6 passed: guest flow with streaming and model switching; stop, regenerate, copy, edit and retry; sidebar search, rename, export, archive and delete; guest upgrade, sign out and sign in; themes and settings; mobile drawer |
| Lint and type check | Clean |
| `npm audit --omit=dev` | 0 vulnerabilities |

Not performed: live end-to-end calls to OpenAI, Anthropic and Gemini with real keys (the adapters are tested against recorded request and response shapes), load testing, and an independent penetration test.

## Getting started

### Prerequisites

- Node.js 22 or later
- PostgreSQL 15 or later (local, Docker or Supabase)

### Run locally

```bash
npm install
cp .env.example .env.local          # then fill in the values

# create the schema (owner connection), then the least-privilege role
MIGRATION_DATABASE_URL=postgres://owner:pw@localhost:5432/joechatbot npm run db:migrate
psql "$MIGRATION_DATABASE_URL" -f db/roles.example.sql   # edit the password first

npm run dev
```

Open http://localhost:3000, choose **Try as guest**, and connect a provider under **Settings → Providers**.

To try the app with no real keys, set `ENABLE_MOCK_PROVIDER=1` in `.env.local` and connect the "Mock" provider with any key that starts with `mock-`.

### Run the tests

```bash
npm run lint && npm run typecheck
npm test                     # unit + integration, needs the joechatbot_test database
npm run build && ENABLE_MOCK_PROVIDER=1 npm start -- -p 3100 &
npm run test:e2e             # Playwright against the production build
```

The integration tests expect a database at `postgres://joechatbot_app:localdev@localhost:5432/joechatbot_test` with an owner connection `postgres://joe:joe@localhost:5432/joechatbot_test`; see `tests/setup.ts` and `.github/workflows/ci.yml`.

## Configuration

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | Yes | Runtime connection using the least-privilege role. With Supabase, use the transaction pooler on port 6543 |
| `MIGRATION_DATABASE_URL` | For migrations | Owner connection used only by `npm run db:migrate`; never set on the app |
| `ENCRYPTION_KEYS` | Yes | Comma-separated `version:base64` 32-byte keys. The last one encrypts; older ones decrypt during rotation |
| `ADMIN_EMAILS` | No | Emails that become administrators when they register |
| `CRON_SECRET` | Yes in production | Bearer token for `/api/cron/cleanup` |
| `DATABASE_POOL_SIZE` | No | Connections per instance (default 5) |
| `ENABLE_MOCK_PROVIDER` | No | Testing only. Enables the offline provider; never set in production |

Generate a key with `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`.

## Deployment

Production runs on **Vercel** (Node.js runtime, Fluid Compute) with **Supabase Postgres**.

1. Create a Supabase project and run `db/migrations/*.sql` as the owner, then `db/roles.example.sql` with a long random password.
2. Import the GitHub repository into Vercel and set `DATABASE_URL` (pooler URL with the `joechatbot_app.<project-ref>` user), `ENCRYPTION_KEYS`, `ADMIN_EMAILS` and `CRON_SECRET`.
3. Deploy. `vercel.json` schedules the daily cleanup job.

Rotating the encryption key: append a new `v2:<key>` to `ENCRYPTION_KEYS` and redeploy. New and re-saved keys use `v2`; existing keys keep decrypting with `v1` until users replace them.

## API overview

All endpoints are same-origin JSON under `/api`, authenticated by the session cookie.

| Area | Endpoints |
|---|---|
| Auth | `POST /auth/guest`, `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`, `GET /auth/me` |
| Providers | `GET /providers`, `PUT /providers/:provider`, `DELETE /providers/:provider`, `POST /providers/:provider/validate` |
| Chat | `POST /chat` (NDJSON stream of `start`, `delta`, `done`, `error`, `title` events; modes `send`, `regenerate`, `edit`) |
| Conversations | `GET /conversations?q=&archived=`, `POST /conversations`, `GET/PATCH/DELETE /conversations/:id`, `GET /conversations/:id/export?format=md\|json` |
| Settings | `GET/PATCH /preferences`, `GET/POST /memories`, `PATCH/DELETE /memories/:id`, `GET /usage?days=7\|30\|90` |
| Account | `PATCH /account/profile`, `POST /account/password`, `GET /account/export`, `DELETE /account` |
| Admin | `GET /admin/overview`, `GET /admin/users`, `PATCH /admin/users/:id` |
| Ops | `GET /health`, `GET /cron/cleanup` (Bearer `CRON_SECRET`) |

## Repository layout

```
db/migrations/        SQL migrations (schema app) and the role template
scripts/migrate.mjs   Migration runner
src/app/              Pages (landing, auth, chat, settings, admin) and API route handlers
src/components/       Chat, settings, admin and UI primitives
src/lib/providers/    OpenAI, Anthropic, Gemini and mock adapters, SSE parser, pricing catalog
src/lib/server/       Auth, crypto, HTTP helpers, rate limits and domain services
tests/                Unit, integration and Playwright end-to-end suites
docs/screenshots/     README images
```

## Engineering decisions

- **Plain SQL over an ORM.** The schema is small, and explicit queries make it obvious that every read and write is scoped to a user and that ciphertext is never selected by accident.
- **Custom sessions instead of a hosted auth service.** Guest-to-account upgrade with data kept in place, and server-side revocation, were simpler to get exactly right in about 300 lines than to bend a third-party flow around.
- **NDJSON instead of raw SSE to the browser.** Typed events (`start`, `delta`, `done`, `error`, `title`) carry saved message ids, so the client can reconcile optimistic messages and the server can report errors mid-stream.
- **Postgres for rate limits.** One fewer service to run. A Redis-backed limiter would be the next step at higher traffic.
- **Unverified keys are kept.** If the provider cannot be reached during validation, the key is saved as "unverified" rather than discarded, and the first chat or a re-validate confirms it. Keys the provider rejects are never stored.

## Known limitations

- No real provider keys were available during development, so live calls to OpenAI, Anthropic and Gemini were not exercised end to end. Request shapes, streaming and error handling are covered by tests with recorded payloads.
- Prices in the cost estimate are a dated snapshot (2026-12-13) and must be updated as providers change them.
- No email delivery: there is no email verification or password reset by email yet.
- Text only: no file or image uploads, and no tool use.
- Rate limits are stored in Postgres so they hold across instances, but they use fixed windows rather than sliding ones.

## License

[MIT](LICENSE) © John Joel Mota
