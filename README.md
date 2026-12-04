# PokerMans

A private, self-paced study game for high school. You study your own material, earn Research Points (RP), and spend them on packs of parody creature cards. Ash Ketchup is the host.

This build covers **Milestone 1A** (offline vertical slice) and **Milestone 1B** (document import with a *mock* generator). There is **no real AI** in this build. See "Known gaps".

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
| `npm run preview` | Serve the built `dist/` locally |
| `npm run catalog:check` | Validate the shipped card catalog and the synthetic expansion fixture |
| `npm run art -- status` | How much artwork is installed, per role |
| `npm run art -- ingest <folder>` | Preview which slot each image in a folder goes to; add `--apply --move` to install ([art workflow](docs/ART_WORKFLOW.md)) |

### Trying it on a phone (same Wi-Fi)

```bash
npx vite --host 0.0.0.0
```

Then open `http://<your-computer's-LAN-IP>:5173` on the phone. This exposes the dev server to your local network only. Do not port-forward it or host it publicly without deciding on hosting first (see DECISIONS.md).

Over plain HTTP the import page uses the phone's file picker, which still offers "Take Photo". Live camera preview needs HTTPS.

All data stays in that browser's IndexedDB, so the phone and the computer have separate data. Use **Settings → Backup** to move data between them.

## Last test results (2026-12-04)

- `npm test`: **7 test files, 96 tests passed, 0 failed.**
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
  - photos and PDFs, with PDF text extraction on the device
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
- **Photos are not read.** There is no on-device OCR. A photographed page needs its text typed or pasted until a vision provider is approved.
- No crop or perspective correction. HEIC (iPhone default) and DOCX are not supported: export as JPEG or PDF.
- No hosting, accounts or sync between devices. Data lives in one browser. Clearing site data erases it unless you have a backup.
- Undecided: whether DEMO cards carry into the real collection when cards are released. Currently they stay separate.
- No final art is installed yet; the pipeline is ready (see [docs/ART_WORKFLOW.md](docs/ART_WORKFLOW.md)). Human names other than Ash Ketchup are proposals.
- Published with GitHub Pages from a public repository (see DECISIONS.md → Deployment). Learner data still stays in each browser.
- Not built (Milestone 2+): adventure, battles, challenges (the page lists them as planned), and the creature-quiz mode.
- Not tested: real phones (only browser emulation), screen readers, Safari.

## Project docs

- [DECISIONS.md](DECISIONS.md): stack, tradeoffs, economy values, open owner decisions
- [CHANGELOG.md](CHANGELOG.md)
- [docs/ART_WORKFLOW.md](docs/ART_WORKFLOW.md): how to drop in real art
- `docs/spec/`: the original spec package (authority)
- `src/content/`: all editable content and config (catalog, dialogue, rewards, packs, demo study set)

## Privacy

- Nothing leaves the device. There are no network calls, analytics or telemetry.
- Generation requires a consent step even with the mock.
- No school material is stored in the repo. The demo study set is made up.
