# Fullstack Atlas

**English** | [Türkçe](README.tr.md)

A study guide for full-stack fundamentals. It covers 397 terms across 16 categories. Each term has a short definition, an analogy, a plain-language explanation, technical details, example code, a sample interview answer and interview questions. The site also offers flashcards (Leitner spaced repetition), a multiple-choice quiz and instant search. It also has an interview practice mode and ordered learning paths. Progress is stored only in the browser's `localStorage`.

The content is written in Turkish. The interface and code conventions are documented in English here.

There is no build step and no dependencies: plain HTML, CSS and ES modules.

## Screenshots

| | |
|---|---|
| ![Home page with the term map and category list](docs/screenshots/home.png) | ![Term page with definition, explanation, analogy and technical details](docs/screenshots/term-detail.png) |
| Home: term map and categories | Term page: definition, explanation, analogy, technical details |
| ![Flashcard view with Leitner review](docs/screenshots/flashcards.png) | ![Multiple-choice quiz question](docs/screenshots/quiz.png) |
| Flashcards (Leitner review) | Multiple-choice quiz |

Mobile layout (390 px wide):

![Home page on a mobile viewport](docs/screenshots/mobile-home.png)

## Interview mode and learning paths

**Interview mode** (`/mulakat`): pick a category (or all) and a question count, optionally a countdown. Each question names a random term; write your answer in the text box, press "Göster" (or `Ctrl+Enter`) to see the term's sample interview answer and technical details next to yours, the site then grades the answer automatically (weak, so-so or good) and shows the coverage percentage and which key concepts were met or missed. The end-of-session summary lists weak terms, which can be repeated right away. Session history is stored in `localStorage` (last 50 sessions). Terms graded weak are also graded "don't know" in the Leitner flashcards so they come back for review.

Grading is local and word-based: each term has 4-6 key concepts (`keyPoints`, each with synonyms in Turkish and English), and a concept counts as met if one of its variants appears in your answer. Turkish suffixes are tolerated by stem matching. It does not understand meaning, so a correct answer in different words can be marked as missed, and mentioning a word is not proof of understanding. Very short answers (under 8 words) are penalised. Thresholds: under 40% weak, 40-74% so-so, 75% and above good. A small "Puana itiraz et / değiştir" option lets you override the grade. Check the scoring with `node scripts/test-score.mjs`.

**Learning paths** (`/rotalar`): ordered routes built from existing term ids in `content/paths.json` (web basics, junior frontend, junior backend, databases, DevOps and deployment, security basics). A route page shows progress (from the "learned" marks), a button to the next unlearned term and an optional note on why each step comes where it does. A term that belongs to a route shows "previous / next in this route" links.

**Mini projects** (`/projeler`): four small hands-on projects, each attached to a route (HTTP server, searchable list, task API, secure login). A project page has a goal, stages you can tick off, acceptance tests and a working example solution. Nothing is locked: progress on the route only changes the suggestion label. Stage ticks are stored with the rest of the progress and are part of the JSON backup. The sources live in `content/projects/<id>/`.

## Accounts and sync (optional)

Signing in is never required. Without an account, progress stays in the browser's `localStorage` as before. With an account (GitHub or Google OAuth, no passwords) progress is synced between devices:

- **Backend:** Vercel Functions in `api/` with a layered structure (`routes` → `services` → `db`, Zod schemas) and Neon Postgres.
- **Security:** OAuth `state` bound to the browser and single-use, PKCE (S256), `__Host-` session cookie (HttpOnly, Secure, SameSite=Lax) with only its SHA-256 hash stored on the server, CSRF check (Origin + token) on every state-changing request, 1 MB body limit and schema validation. Accounts are never merged by email; a second provider is linked only on explicit request while signed in. Users can delete their account and all server-side data from the settings page.
- **Sync:** field-level merge of the `atlas.v1` data shared by browser and server (`assets/js/progress-core.js`): newest review wins per card, unmarking and progress resets are kept as timestamps so they are not resurrected by another device, offline changes are sent when the connection returns, and local data is merged (not replaced) on first sign-in. Daily activity counts are kept per device (a random id per browser), so two devices used on the same day add up without double counting.
- **Rate limits and schema:** Postgres-backed fixed-window limits (sign-in per IP, sync and account deletion per account; only hashes of the keys are stored) return `429` with `Retry-After`. The first API request applies pending migrations under a transaction-level advisory lock, so no manual migration step is needed (`npm run db:migrate` still works).
- **Off by default:** until the environment variables are set, `/api/me` reports `enabled: false`, the sign-in UI is hidden and the site behaves exactly as a static site. Setup steps (env variables, callback URLs, Neon and OAuth apps) are in [docs/hesap-kurulum.md](docs/hesap-kurulum.md) (Turkish).

## Running locally

Content is loaded with `fetch` and pages use clean URLs, so do not open `index.html` directly from the file system. Use the bundled dev server (no dependencies), which applies the same rules as `vercel.json`:

```sh
node scripts/serve.mjs        # then open http://localhost:8000 (optional port: node scripts/serve.mjs 3000)
```

The static site needs no install. The account API and its tests need `npm ci` (Node 22+); `node scripts/serve.mjs 8000 --api` also serves `/api/*` using the environment variables described in [docs/hesap-kurulum.md](docs/hesap-kurulum.md).

Routes are clean paths handled with the History API: `/konular`, `/konu/<category-id>`, `/terim/<term-id>`, `/kartlar`, `/kartlar/<category-id>`, `/test`, `/test/<category-id>`, `/mulakat`, `/mulakat/<category-id>`, `/rotalar`, `/rota/<route-id>`, `/projeler`, `/proje/<project-id>`, `/arama`, `/ayarlar`, `/gizlilik`, `/tanitim`. Old hash links (`/#t-<term-id>`, `/#konular`, …) are redirected to the new path on load. Deep links and reloads need an SPA fallback: on Vercel the `rewrites` in `vercel.json` serve `index.html` for these paths, real files are served as-is and any other path gets `404.html` with status 404. Asset and content URLs are root-absolute, so the site must be served from the domain root (a plain static server such as `python -m http.server` breaks on deep links and reloads).

Shortcuts: `/` opens search. On flashcards, `Space` flips, `1` `2` `3` rate a card (don't know, hard, easy), `Left` goes back, `Right` skips. In the quiz, `1`-`4` selects an answer.

## Structure

```
index.html
assets/css/   tokens.css (colors, type, 16 category colors) · base.css · views.css
assets/js/    app.js (rendering, theme) · router.js (clean-URL routes, old hash redirects) · data.js (content loading) · md.js (Markdown + highlighting)
              views.js (home, category, term) · cards.js · quiz.js · interview.js · paths.js · projects.js · search.js · store.js · ui.js
              progress-core.js (progress schema, migration, sync merge; shared with the server) · account.js (optional sign-in and sync)
api/          me.js · sync.js · account.js · auth/ (Vercel Functions entry points)
api/_lib/     app.js · routes/ · services/ · db/ (repo.js, migrations/) · schemas.js (Zod) · providers.js (GitHub, Google)
content/      catalog.json (categories and term ids) · <category-id>.json · paths.json (learning paths) · projects.json and projects/ (mini projects) · SCHEMA.md
scripts/      validate-content.mjs · validate-paths.mjs · validate-projects.mjs · test-projects.mjs · test-*.mjs · smoke.mjs · e2e-accounts.mjs · db-migrate.mjs
```

If a category file is missing or malformed, the app keeps working and shows that category as "coming soon".

## Adding content

1. Add the term to the relevant category in `content/catalog.json` (`id` in kebab-case, `term` is the display name). Ordering is defined here.
2. Add the term object with the same `id` to the `terms` array of `content/<category-id>.json`. Fields and writing rules are described in `content/SCHEMA.md`.
3. Validate:

```sh
node scripts/validate-content.mjs                    # all category files
node scripts/validate-content.mjs content/dns.json   # a single file
node scripts/validate-content.mjs --quiet            # summary only
```

The script exits with code 1 on errors. Warnings (item counts, missing terms, HTML tags outside backticks) do not affect the exit code.

Learning paths are defined in `content/paths.json`: a `paths` array, each with `id`, `title`, `desc`, `category` (its color) and `steps` (`{ "id": "<term-id>", "note": "optional" }`). Check that every id exists in the catalog:

```sh
node scripts/validate-paths.mjs
```

Mini projects are defined in `content/projects.json` (see `content/SCHEMA.md`). Check the definitions and run every example solution against its acceptance tests:

```sh
node scripts/validate-projects.mjs
node scripts/test-projects.mjs
```

Browser smoke test (headless Chrome: every route, old hash redirects, server status codes, in-app navigation with back/forward, scroll and focus, then offline deep links from the service worker; set `CHROME_PATH` if needed, Node 22+):

```sh
node scripts/smoke.mjs
```

Account and sync tests use an in-memory Postgres (PGlite) and a fake OAuth provider, so no real accounts or database are needed:

```sh
npm ci
node scripts/test-sync.mjs       # merge rules
node scripts/test-api.mjs        # API: state, PKCE, cookies, CSRF, validation, linking, sync, logout, account deletion
node scripts/e2e-accounts.mjs    # headless Chrome: two devices, offline, service worker, logout, account deletion
```

For development, sample terms can be placed in `content/_sample.json` (git-ignored). Opening `/?dev` fills in only the terms that have no content yet.
