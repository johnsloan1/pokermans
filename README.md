# PokerMans

A private, self-paced study game for high school. You study your own material, earn Research Points (RP), and spend them on packs of parody creature cards. Ash Ketchup is the host.

This build covers **Milestone 1A** (offline vertical slice) and **Milestone 1B** (document import with a *mock* generator), plus **player sign-in, online saves and an admin page**. There is **no real AI** in this build. See "Known gaps".

**Live site:** https://flashcards.pondsworth.com (admin page: `/#/admin`). It runs on a Cloudflare Worker with a D1 database; see [Hosting](#hosting-cloudflare).

## Run it

Requires Node 20+ (tested on Node 26.13).

```bash
npm install
```

```bash
npm run dev
```

Open http://127.0.0.1:5173. Demo mode is on at first launch: sample subjects are loaded, and the planned First Mistakes cards can be collected as **DEMO** cards.

> **This Mac only:** `~/.npm` is owned by root, so `npm install` fails with EACCES. Install with a private cache instead:
> `npm_config_cache=/tmp/pokermans-npm-cache npm install`

### Other commands

| Command | What it does |
|---|---|
| `npm test` | Run all unit/integration tests once (Vitest + fake IndexedDB) |
| `npm run test:watch` | Tests in watch mode |
| `npm run typecheck` | TypeScript check only |
| `npm run build` | Typecheck and build static files into `dist/` |
| `npm run preview` | Serve the built `dist/` locally (no sign-in: one local game) |
| `npx wrangler dev --local --port 8787` | Run the full app with sign-in and admin on a local test database (needs `.dev.vars`, see below) |
| `npm run catalog:check` | Validate the shipped card catalog and the synthetic expansion fixture |
| `npm run art -- status` | How much artwork is installed, per role |
| `npm run art -- ingest <folder>` | Preview which slot each image in a folder goes to; add `--apply --move` to install ([art workflow](docs/ART_WORKFLOW.md)) |

### Trying it on a phone (same Wi-Fi)

```bash
npx vite --host 0.0.0.0
```

Then open `http://<your-computer's-LAN-IP>:5173` on the phone. This exposes the dev server to your local network only. Do not port-forward it or host it publicly without deciding on hosting first (see DECISIONS.md).

Over plain HTTP the import page uses the phone's file picker, which still offers "Take Photo". Live camera preview needs HTTPS.

The plain dev server has no sign-in, so each browser keeps its own local game. Use **Settings → Backup** to move data between them, or use the live site, where saves follow the player.

## Hosting (Cloudflare)

- `worker/index.ts` serves the built site and the `/api/*` routes. `migrations/` holds the D1 tables. Config is in `wrangler.jsonc`.
- **Players** sign in with a first name and a 4–8 digit PIN. PINs are stored only as salted HMAC hashes. 5 wrong PINs lock that name for 15 minutes; there are per-IP limits too.
- **Saves** are the backup format (gzipped) plus each original photo/PDF, stored per player in D1. The game works offline and uploads a couple of seconds after each change. Two devices editing at once are merged.
- **Admin** (`/#/admin`, password only): see players and progress, add/remove players, reset PINs, rename, give RP or packs (applied once on the player's next sync), browse all cards, creatures and sample quizzes.
- **Secrets** live only in Cloudflare, never in the repo or the browser: `PIN_PEPPER` (random) and `ADMIN_PASSWORD` (set by the owner). Change the password with `npx wrangler secret put ADMIN_PASSWORD`. Gift alerts need `VAPID_KEY`; make and set it without displaying it: `npm run -s vapid-key | npx wrangler secret put VAPID_KEY` (making a new one later turns alerts off on every device until players turn them on again).
- **Deploy:** `npm run build && npx wrangler deploy`. New tables: `npx wrangler d1 migrations apply pokermans --remote`. There is no automatic deploy yet.
- **Local:** create `.dev.vars` (gitignored) with `ADMIN_PASSWORD`, `PIN_PEPPER` and `INSECURE_COOKIES="1"`, then run `npx wrangler dev --local --port 8787`.
- Search engines are told not to index the site (`robots.txt` and a `noindex` tag).

## Last test results (2026-12-04)

- `npm test`: **16 test files, 188 tests passed, 0 failed.**
- `npm run build`: succeeded.
- Test files:
  - `catalog.test.ts`: IDs unchanged; validation; the synthetic second expansion loads with no code changes.
  - `study.test.ts`: grading, scheduler, cycles, mastery, sessions.
  - `economy.test.ts`: reward rules, session bonus, pack odds and fallback, seeded draws.
  - `storage.test.ts`: idempotent ledger, no double rewards on retry or reload, pack redemption and reveal, direct purchase, exchange, backup round-trip and migration, restore.
  - `ingest.test.ts`: consent gate, idempotent jobs, cancel/resume, draft validation, evidence check, approval.
  - `cards.test.tsx`: rendering of all formats and edge cases.
  - `art.test.ts`:
    - image sniffing and shape checks, unsafe SVGs refused
    - filename matching, including refusing to guess
    - manifest edits change one line only
    - install, replace/archive, review status, folder ingest
    - portraits load; pack wrappers are stable
  - `server.test.ts` (Worker + an in-memory D1):
    - sign-in, lockouts, CSRF header, unique names, PIN reset, sign-out
    - chunked saves, conflicts, two-device sync and merging, file sync and deletion
    - admin gifts applied exactly once; local/offline detection
  - `ai.test.ts` (Claude photo reader, against a fake Anthropic API; nothing is billed):
    - off without a key; sign-in required; only the image is sent; non-images refused
    - cost recorded; monthly limit and per-player daily limit enforced; errors and refusals explained

Also checked by hand in the browser, desktop and 360px mobile width:
- home, quiz and flashcard sessions (including resume after reload)
- rewards, shop, pack opening, binder, card gallery
- PDF + text import → mock drafts → approve → study session from imported material
- Art Studio:
  - dropped test images previewed on the real card, back, pack and portrait
  - a wrong-shape image was refused
  - install wrote the files and the manifest, and the art appeared after the page reloaded
  - the test art was then removed again

## What works

- **Library:** subjects, units, concepts and questions. Manual entry, CSV/JSON question import, editing with revision history, flag/archive.
- **Study:**
  - flashcards, quiz (MCQ, true/false, short answer, cloze, numeric) and adaptive review
  - session lengths of 5/10/20/custom/open-ended
  - pause/resume, "I was right" override, flag a question
- **Review scheduling** (1/3/7/14/30 days) and mastery per concept. There are no streaks, timers or guilt mechanics.
- **Reward ledger:**
  - append-only and idempotent: retries, reloads and double clicks never grant twice
  - all values are in `src/content/config/rewards.v1.json`
- **Shop:**
  - packs with draws committed at redemption, so a reload never rerolls
  - direct card purchase and duplicate exchange
- **Binder** with filters, the **PokerDex**, a **card gallery** with edge cases, and live card rendering with labelled placeholder art.
- **Catalog:** bundles are loaded, validated and diffed. New expansions are data-only (see `src/content/catalog/expansions/README.md`).
- **Import (1B):**
  - photos (including iPhone HEIC, converted to JPEG on the device) and PDFs, with PDF text extraction on the device
  - **Read text from photos:** a free on-device reader (Tesseract, printed English text, nothing uploaded) or, for signed-in players who agree, Claude reading the page photo on the server (handwriting too), within a monthly spending limit the owner sets on the admin page
  - pasted text, page viewer, rotate, per-page text editing
  - resumable and cancellable jobs
  - draft review with source excerpts; approve, edit, flag, discard
- **Artwork pipeline:**
  - Art Studio page: drop and preview on the real components, then install
  - `npm run art` command and a Dropbox Art Inbox
  - see [docs/ART_WORKFLOW.md](docs/ART_WORKFLOW.md)
- **Settings:**
  - text size, reduced motion, high contrast, sound (off by default)
  - demo mode, backup/restore (merge or replace), delete everything

## Known gaps (not built or not working yet)

- **No real AI.** The "Mock generator (not AI)" pattern-matches sentences. Its questions are rough and some are odd. A real provider needs owner approval (provider, cost cap, data handling) and a server-side key, never one in the browser. The interface is ready (`src/adapters/ai/provider.ts`).
- **Photo reading:** the on-device reader only handles printed English and struggles with handwriting, angled shots and glare. Claude reading needs the owner's Anthropic API key (`npx wrangler secret put ANTHROPIC_API_KEY`); until then it shows as not set up. Tested against a fake Anthropic API only: **no real Claude call has been made yet.**
- No crop or perspective correction. DOCX and PPTX are not supported: export as PDF. HEIC conversion was tested in a Chromium browser (bundled decoder), not yet on a real iPhone (Safari decodes it itself).
- Sign-in is first name + PIN, set up by the admin. There is no self sign-up, email or password recovery; the admin resets PINs.
- Cards become real prizes once their card art is approved (owner decision, 2026-12-05). Demo mode is off by default; DEMO cards collected earlier stay in their separate inventory.
- No final art is installed yet; the pipeline is ready (see [docs/ART_WORKFLOW.md](docs/ART_WORKFLOW.md)). Human names other than Ash Ketchup are proposals.
- The source is in a public GitHub repository. The GitHub Pages copy has been taken down; the live site is the Cloudflare one.
- Not built (Milestone 2+): adventure, battles, challenges (the page lists them as planned), and the creature-quiz mode.
- Not tested: real phones (only browser emulation), screen readers, Safari. Sign-in and sync were tested end to end on a local Worker; on the live site only the sign-in and admin pages were checked by hand.

## Project docs

- [DECISIONS.md](DECISIONS.md): stack, tradeoffs, economy values, open owner decisions
- [CHANGELOG.md](CHANGELOG.md)
- [docs/ART_WORKFLOW.md](docs/ART_WORKFLOW.md): how to drop in real art
- `docs/spec/`: the original spec package (authority)
- `src/content/`: all editable content and config (catalog, dialogue, rewards, packs, demo study set)

## Privacy

- On the live site, each player's game, including their school material (photos, PDFs, typed text), is stored in the owner's Cloudflare D1 database so it follows them between devices. The owner approved this. Only the player and the admin can see it.
- On the plain dev server or any static copy, nothing leaves the device.
- There are no analytics or telemetry, and Worker logging is turned off.
- **Claude photo reading:** only when a signed-in player picks it and agrees (consent is stored and can be withdrawn in Settings). Only the page image is sent to Anthropic, from the server, never with the player's name. The server keeps a record of token counts and cost per read, never the image or the text. The API key is a Cloudflare secret and never reaches the browser.
- The on-device reader's files are served by the site itself; nothing is fetched from a CDN.
- Generation requires a consent step even with the mock.
- No school material is stored in the repo. The demo study set is made up.
