# PokerMans — Decisions log

Newest authority: `docs/spec/POKERMANS_GAME_SPEC.md` (v1.0). Entries are dated; superseded decisions stay with a note.

## 2026-12-04 — Milestone 0

### Environment found
- macOS, Node 26, npm 11, git. No existing repository: initialised a new one.
- No AI provider, API key, hosting account or sync backend is configured. None were assumed.

### Stack
- **React 18 + Vite + TypeScript**, client-only for Milestone 1A/1B. Small, standard, no framework lock-in.
- **IndexedDB via `idb`** for all learner data (study records, sources incl. original image/PDF blobs, attempts, ledger, packs, ownership, settings). Tested in Node with `fake-indexeddb`.
- **pdf.js (`pdfjs-dist`)** in the browser for PDF text extraction and page rasterising. Runs on-device; no upload.
- **Vitest** for unit and storage-integration tests. Card components are tested with `react-dom/server` rendering (no browser needed).
- Hash routing (`#/library`) implemented in ~40 lines rather than adding a router dependency.

### Module layout (spec §9)
```
src/app            shell, routes, app state hook
src/features/*     screens: home, library, import, study, session, results, shop, packs,
                   collection, pokerdex, progress, challenges, settings, content
src/domain/catalog types, registries, validator/loader, manifest, diff
src/domain/study   grading, scheduler, session queue, mastery
src/domain/economy reward rules, pack odds/draws, shop prices
src/components/cards CardFront, CardBack, ArtSlot, TypeIcon, AttackRow, RarityMark,
                   FoilOverlay, CardInspect, CardGrid, PackReveal
src/adapters/storage IndexedDB schema + migrations, transactional repo, backup/restore
src/adapters/ai    AiProvider interface, MockProvider (deterministic, labelled)
src/adapters/document PDF/image handling, checksums
src/content        catalogs (unchanged copies), humans, config, demo material
tests/             unit + integration, fixtures (synthetic only)
```

### Persistence and deployment tradeoffs
| Option | Pros | Cons |
|---|---|---|
| **Local browser only (chosen for now)** | Zero cost, private by default, works offline, nothing to secure on a server | Data lives in one browser on one device. Phone-captured pages don't appear on the desktop. Clearing site data deletes everything except exported backups. |
| Home-network server (Node + SQLite on a home machine) | Phone capture + desktop study share data, secrets stay server-side, low cost | Needs a machine left on, LAN HTTPS for the phone camera, basic auth |
| Private hosted site with login | Works anywhere | Hosting cost, real auth, a minor's data on a third-party host, provider retention review |

Phone camera note: browsers only grant the live camera on HTTPS or localhost. The `<input type="file" capture>` route works over plain LAN HTTP on most phones and is the fallback. **Device sync and any hosting need owner approval and are not built.**

The storage layer is an interface (`Repo`) so a server-backed implementation can replace it later.

### AI provider
- `AiProvider` interface: `extractPage`, `generateDrafts`, `alternativeWording`, `tutor`. Bounded inputs, schema-validated outputs.
- `MockProvider` is deterministic and local. It **does not read images** (returns a low-confidence "no OCR performed" result) and generates drafts from text with simple sentence heuristics. It is labelled "Mock — not AI" everywhere it appears.
- A real provider must run **server-side** (key never in the browser bundle, no `VITE_` secrets). Not built: requires owner choice of provider, cost limits, data-retention review and approval. See README "Still needed for first release".
- Consent is recorded per provider in settings; non-local providers are blocked until consent is given.

### Schema / IDs
- Supplied creature IDs (`PM-C0001`…), set `FM` and card IDs (`FM-001`…`FM-063`) are loaded unchanged from the original JSON. Tests assert the full ID list.
- Catalog content is data: `src/content/catalog/*.json` plus optional expansion bundles in `src/content/catalog/expansions/*.json` (auto-discovered) and learner-imported bundles stored in IndexedDB. No code per creature or set.
- Registries (types, rarities, formats, kinds, classifications, release states) live in `registries.v1.json`; unknown values render with a labelled fallback.
- Art: `card.artAssetId` → `ASSET_MANIFEST.csv` row → relative path under `public/art/`. Only rows with status `approved`/`final` load an image; everything else shows a labelled placeholder. Paths are validated (no absolute paths, schemes or `..`).
- Learner data uses random IDs (`crypto.randomUUID`), UTC ISO timestamps, local-time display.

### Economy decisions (all values in `src/content/config/*.json`)
- **Review cycle**: each question has a cycle counter. A new cycle starts when the item is first seen or once its scheduled review time has passed. Per-question rewards are keyed `reason:questionId:cycle`, so reloads, retries and replays never double-grant, and repeating an item that isn't due earns nothing (practice still allowed).
- Only the **first graded attempt in a cycle** can earn the independent-correct point. A miss schedules the item for ~20 hours later ("next day"). The **recovery bonus** goes to the first independent correct answer in a later cycle after a cycle that ended in a miss, so missing on purpose isn't profitable.
- **Session bonus**: ≥5 distinct valid attempts, selected set finished (or open-ended session ended voluntarily), and ≥3 of them first-in-cycle. Keyed by session ID.
- Hints mark the attempt as assisted: attempt point yes, independent-correct point no.
- Learner grade correction upward grants any now-eligible point through the same idempotency key; nothing is ever clawed back.
- **Demo inventory**: every supplied card is `planned`, so nothing is collectible in production mode. Demo mode (on by default, clearly badged) treats planned cards as collectible and stores ownership in a separate `demo` inventory. RP is shared because it was genuinely earned. Migrating demo cards into the real inventory is an owner decision and not implemented.
- Packs: draws committed at redemption; ownership granted per revealed card once (`grantedIdx`). Draws with replacement. Rarities with no eligible cards are dropped and the rest renormalised; an empty pool uses its fallback; if any slot has nothing eligible, purchase is refused.
- Duplicate exchange (milestone 2 in the spec, cheap to add now): only copies above 1 can be exchanged; values 4/8/12 are below direct prices, so no loop.

### Test strategy
Pure functions for grading, scheduling, rewards, odds, catalog validation and diffs; storage integration tests on `fake-indexeddb` that reopen the database to simulate reloads; catalog expansion test with a synthetic second set + 22nd creature; backup round-trip and invalid-restore tests; server-side render tests for card edge cases. Manual browser check for layout at 360px and desktop.

### Blockers / owner decisions outstanding
1. AI provider, model, cost cap, data-retention review → required for real source-backed generation (first-release requirement).
2. Deployment / multi-device sync.
3. Local OCR for photographed pages is not built (an on-device OCR engine would need large downloads). Photos currently need manual text entry or a real vision provider.
4. Final art, logo, card back, pack wrappers (placeholders in place).
5. Whether demo-mode cards migrate into the real inventory once cards are released.

## 2026-12-04 — Artwork pipeline and deployment proposal

### Artwork
- **Install path:** files go into `public/art/<manifest path>`, and the manifest row's `status`, `path` and `revision` are edited in place.
  - The game shows art only when the row's status is `approved` or `final`.
- **One shared code path:** the CLI, the dev-server endpoint and the tests all use `scripts/artInstall.ts`. The matching and checking logic is pure, in `src/domain/catalog/artIntake.ts`, and the browser uses it too.
- **The dev-server install endpoint is local-only.** It exists only under `vite dev`, answers loopback requests only, and is absent from the built site. A built website cannot change its own files.
- **Portraits use a supplement manifest** rather than new rows in the supplied CSV, which keeps the supplied file's 136 rows intact.
- **No image conversion.** Converting PNG to WebP would need a native dependency, so files keep their real type and the path's extension follows the file.

### Deployment (proposal — needs owner approval)
- **Recommended: GitHub Pages**, built by `.github/workflows/deploy-pages.yml` on each push to `main`.
  - The site is static: study material, progress and cards stay in each browser's IndexedDB and are never uploaded.
  - Updating the site means committing to `main`. New art: install it, then commit.
- **Choices for the owner:**
  1. **Public repo.** Pages is free, but the source and spec docs (including the internal inspiration notes) are visible to anyone.
  2. **Private repo.** Pages needs a paid GitHub plan, and the site URL is still public, just unlisted.
- **Before publishing:**
  - Install the GitHub CLI and sign in (`brew install gh`, then `gh auth login`, done by the owner).
  - Create the repo and enable Pages → "GitHub Actions".
- **Not solved by Pages:** sync between devices (still backup/restore) and a server for a real AI key. A real AI provider needs a small server or serverless function, never a key in the site.

## 2026-12-04 — Sign-in, online saves and hosting

- **Owner asked for** first-name + PIN sign-in, saves on any device, and a password-protected admin page, on flashcards.pondsworth.com. The owner approved storing players' saves, including school material, in a Cloudflare D1 database on their own account.
- **Chosen: Cloudflare Worker + static assets + D1** (free plan). pondsworth.com DNS was already on Cloudflare, so the custom domain needed no DNS changes. One Worker serves the site and `/api/*`.
- **Auth:** PIN hashed with HMAC-SHA256 (secret pepper + per-player salt). Lockouts: 5 wrong PINs per name / 15 min; 30 failures per IP / 15 min; 8 admin failures per IP / 15 min. Sessions are random tokens stored hashed; cookies are HttpOnly, Secure, SameSite=Strict, scoped to `/api`. Every write needs an `x-pokermans` header (CSRF). A 4-digit PIN is weak on its own; the lockouts are what make it acceptable for this use.
- **Sync:** the whole save (backup format without files, gzipped, 1 MB chunks) with a revision number. A stale upload gets 409; the client takes the server copy and adds its own new records back on top, then uploads again. Files are uploaded separately and only files still referenced are kept.
- **Admin gifts** are stored server-side and applied by the player's app exactly once (ledger key `gift:<id>`).
- **Wrangler login** was limited to Workers, D1, routes, SSL and read-only account/zone scopes.
- **GitHub Pages** copy taken down (it had no sign-in and confused which site is real). The workflow now only tests and builds.
- **Not done:** automatic deploys from GitHub (needs a Cloudflare API token the owner would create), self sign-up, account recovery beyond admin PIN reset.

## 2026-12-04 — Reading photos (HEIC, on-device OCR, Claude)

- **Owner chose "Both":** a free on-device reader for everyone, plus Claude as an opt-in, better reader with a monthly spending limit the owner sets.
- **HEIC:** Safari decodes HEIC natively; other browsers lazy-load `heic-to` (libheif compiled to WebAssembly, LGPL-3.0, ≈3 MB, only downloaded when a HEIC file is picked). Converted to JPEG before storing, so every later step only sees JPEG.
- **On-device reader:** `tesseract.js` 7 with the `eng` "best_int" LSTM model. Files are copied into `public/ocr` at build time (`scripts/ocrAssets.ts`) so nothing comes from a CDN. Images are greyscaled and scaled to ≈2000 px before reading.
- **Claude reader:** runs in the Worker with the official `@anthropic-ai/sdk`; the key is the `ANTHROPIC_API_KEY` secret. Model `claude-opus-5-5` (the current default model) at `effort: low`, structured JSON output (`text`, `readability`, `note`), and the server-side refusal fallback (`fallbacks: "default"`). The image is downscaled to 1568 px on the long side and sent as JPEG. The prompt tells Claude to transcribe only, and to treat any text in the image as content, not instructions.
- **Cost control:** the cost of each read is worked out from list prices ($4 / $20 per million input/output tokens) and stored. Reads stop once the month's total reaches the owner's limit (default $5). The read that crosses the limit is allowed to finish, so a month can end slightly over. Each player is limited to 40 pages a day. Rough cost: a few cents per page.
- **Consent:** first Claude use per player shows exactly what is sent; consent is stored in the player's settings (synced) and can be withdrawn in Settings.
- **Since 0.7.0:** Claude also writes the questions (see "One-step study material" below).

## 2026-12-05 — Real prize cards

- **Owner decision:** a card becomes a real prize as soon as its card illustration is approved. Each creature's three cards join as their art is delivered. The owner agreed in the art-production session and confirmed publishing here ("Yes, publish").
- **How:** `releaseFinishedCards` in the catalog loader marks a `planned` card `released` when its `artAssetId` row is approved/final. The supplied `CARD_CATALOG.json` is not edited. Retired cards are untouched.
- **Demo mode** defaults to off. Saved settings without `realPrizesSince` are switched off once. Demo cards stay in their own inventory and are not migrated.
- **Effect while few cards are finished:** packs only contain finished cards. The odds table already leaves out rarities with no cards.

## One-step study material (0.7.0)

- **Why:** uploading a guide, then reading pages, generating drafts and approving each one on separate pages was too much work. Upload now ends on "Ready to study".
- **Questions go into play automatically** when they pass the automatic checks (answer among the choices, true/false answers, blanks present, the cited page exists and the quoted line is on it). Failing ones are kept aside for an optional look. "Let me look over the questions before they count" keeps the old approve-first behaviour.
- **Claude writes the questions** when the player is signed in, Claude is set up, and they've agreed. Otherwise the on-device pattern-matcher is used and labelled "not AI". There is no silent switch from Claude to the mock: if Claude fails, the player sees why and can choose the on-device generator.
- **What is sent:** the unit name and page text (and photos of pages that still need reading). No player name or game data. Server-side only; the key is a Worker secret. Every request is recorded with token counts and cost only, and counts toward the owner's monthly cap and the per-player daily limit.

## 2026-12-05 — Flashcard points taper; quiz is multiple choice

- **Owner direction:** players shouldn't get rich on flashcards, but should always get something; missed cards should come back more often; flashcards default to all cards for a baseline; the quiz is multiple choice only, with a Practice Test for every question type.
- **How:** a daily count of first-in-cycle flashcard reviews (meta `flashcardDay`, local day) drives `flashcardTaper` in `rewards.v1.json`: 1 RP each for the first 20, 1 per 2 through 60, then 1 per 5. The flashcard session bonus is keyed per day (`session-flashcards:<day>`). Ordering and second showings: `flashcardRank` / `flashcardRepeats` in `session.ts`.

## 2026-12-05 — Snorelax renamed Napocalypse

- **Owner decision**, confirmed directly in the game session: creature PM-C0006 and its cards FM-006/027/048 are named "Napocalypse". Only the `name` fields in the supplied catalogs changed; all IDs stay the same.

## 2026-12-05 — Gift alerts (Web Push) and scheduled gifts

- Owner asked for phone notifications when a gift appears, voiced as a gift from the game, plus scheduled gifts and scheduled alerts. Owner approved the outside connection ("Let's build up that push").
- **Web Push with VAPID, sent with no payload.** Push services (Google, Apple, Mozilla, Microsoft) receive only an empty, signed wake-up for a device address; nothing about the player, gift or study material. The device shows a fixed message. No third-party library and no API key in the browser: the VAPID private key is a Cloudflare secret, and only the public half goes to the browser.
- Subscriptions are accepted only for known push-service hosts (no open relay), at most 5 devices per player, are dropped when the push service says they're gone, and are deleted with the player. Signing out turns alerts off on that device.
- Alerts are about gifts only, never reminders to study (no streaks, timers or guilt).
- Scheduled gifts use `grants.available_at`; the player's app can't see a gift before then. A cron every 10 minutes sends alerts for gifts that have become available; gifts sent now alert at once. Each gift alerts once; a player with several new gifts gets one alert per run.
- iPhone: needs iOS 16.4+ and PokerMans added to the Home Screen (Apple's rule for web apps); the app tells players this.
- The 192/512 app icons are upscaled from the 180px touch icon for now. A proper app icon is art work for the art pipeline.

## 2026-12-05 — First visit, Claude-written questions, achievements, progress reset (0.10.0)

- **Owner decisions** (directly in the game session, 2026-12-05): the first visit is one sign and one "Upload study material" button that asks only for the subject, then a 5-card flashcard round as soon as 5 questions are ready; an achievement card after that first round; units and test dates are prompted on a later visit, not the first; the sample subjects are gone; the home screen is "Study what you've set up" plus "Upload more study material"; existing players' progress is reset while their accounts are kept. Nothing was built until the achievement art was approved.
- **Claude writes the questions by default** (owner: Claude should write most questions unless they're already written out; the owner accepts the cost). In the welcome flow the player isn't asked a separate yes/no: the screen states, before anything is sent, that Claude (Anthropic) reads the pages and writes the questions, that only the pages are sent and that they aren't used for training. Continuing records the same consent entries the build panel uses, so it can still be withdrawn in Settings. The monthly AI spending limit still applies. When Claude isn't available (signed out, not set up, limit reached), the on-device generator (not AI) is used and labelled.
- **Earned-only cards** use a new release state `earned` (not collectible), so packs, the shop and exchange can never offer them. A card's `achievement {id, title, text}` names a rule in `domain/economy/achievements.ts`; unknown ids never unlock. Each achievement is granted once and recorded in the local game, so it syncs like any other card.
- **Mascots:** Gloatengo (PM-C0022) is the achievement card for now; Hitmonchamp (PM-C0023) is planned for later achievements.
- **Progress reset** uses a per-player reset count on the server. A device that hasn't caught up is refused when it uploads and, on its next download, clears its local game (keeping display settings and installed card sets) before syncing. Without this, a device holding the old game would quietly upload it again. It can't be undone, so the admin types the player's name to confirm.


## 2026-12-13 — Picture practice is part of the unit

- **Owner decision:** any study game or tool that already exists should be part of a unit's regular study, so an upload adds the Training Ground packs its pages cover without asking.
- Adding is stricter than suggesting (`domain/training/match.ts`): it needs a telling phrase or several matches, the subject's name must not point elsewhere (no geometry in English), and Texas and US-states packs need those places to be the topic. Weaker matches stay as one-tap suggestions on the guide's page.
- Guides uploaded before this are not changed on their own; their page offers the packs.

## 2026-12-13 — Big uploads, unanswered reviews, ready-made sets

- **Owner decisions:** review questions without answers may be answered from general knowledge for the Texas standards (TEKS), and those answers are labelled; a key uploaded later amends them. The teacher's key always wins over notes, and notes win over general knowledge.
- Long uploads are split into units and pause at the daily limit, so nothing is dropped without saying so.
- What is sent to Claude now includes the subject's name, and pictures of review pages whose questions depend on a graph or diagram.
- **Ready-made question sets** (owner: avoid using the site's budget). Sets are written and checked outside the site, stored on the server, and reach a player only when the admin sends them. The player's app adds them without calling Claude. Set files hold student material, so they stay in the ignored `private/` folder.
- App versions that don't know about sets aren't offered them, so an open old tab can't mishandle one.
