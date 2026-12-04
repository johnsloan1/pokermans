# PokerMans — Product & Development Specification
**Version 1.0 | Initial implementation brief for Claude | Private, self-guided study game**

## 1. Product vision
Build a polished browser-based learning and creature-collecting game for a 16-year-old high-school student. The game is hosted by Ash Ketchup, an absurdly earnest creature trainer. The player uploads their actual school material, chooses any study activity, learns at their own pace, and earns fictional currency for meaningful study. Currency buys collectible PokerMans cards or packs. The cards are humorous collectibles, not the flashcards used to study. Both can exist independently. No fixed curriculum, mandatory schedule, linear campaign, paid rewards, or real-money economy.

The first release must work with a small number of placeholder images. Do not wait for final artwork or generate replacement character designs in Claude. The 21 creatures and 63 planned cards supplied in the shared catalogs are the opening collection, not limits. Target a game that can grow to hundreds of creatures, multiple expansions and thousands of cards.

### Non-negotiable product rules
- Every subject and study mode is available without unlocking it through play. The learner can choose, skip, pause, resume, or stop any session, even after one question. Saved rewards never disappear due to mistakes or absence.
- Suggestions are optional and can be dismissed. No streak loss, compulsory daily quests, guilt messaging, rank pressure, forced timers, energy limits, expiring offers, or notifications by default. Do not depict creatures as suffering because the learner is absent.
- Rewards acknowledge meaningful attempts, improvement and correct independent recall. An incorrect answer is a learning opportunity, not a loss of currency. No score requirement to access learning material.
- No real-money purchases, advertising, public profiles, chat between players, public leaderboards or casino-like near-miss presentation. Allow predictable direct card acquisition alongside randomized packs. No artificial scarcity.
- Age-appropriate but not childish. Dry, absurd humor, satisfying visuals, fast navigation and skippable effects. Never ridicule the learner or tie the character's incompetence to the learner's intelligence.
- Make the interface accessible, responsive, keyboard-operable, usable on a phone camera and desktop browser. Provide reduced motion, mute, text scaling, visible focus, adequate contrast and a plain study mode.

## 2. World, characters and narrative
Working setting: the **PokerMans League**, a gloriously incompetent creature-research and training organization. The world is lightly framed by a trainer headquarters, lab, shop and collection archive. The player is a free agent, not a student who must complete an assignment. Working taglines: “Incredible powers. Questionable execution.” and “Your adventure. Your pace.”

### Human cast (proposed names except Ash Ketchup, which is required)
| Stable ID | Character | Role | Design / dialogue direction |
|---|---|---|---|
| HUMAN-ASH | Ash Ketchup | Main host, home, onboarding, optional suggestions | Teen/young-adult adventurer, tomato-red jacket, cream accents, ketchup-bottle-shaped zipper pull, messy hair. Overconfident and friendly; distinct original silhouette and clothing, not a copy of an existing trainer. |
| HUMAN-OATS | Professor Oatmeal | Research lab, source import, concept generation, PokerDex | Eccentric older researcher, rumpled oat-colored lab coat, mismatched socks, serious clipboard. |
| HUMAN-MUSTARD | Misty Mustard | Quiz and practice exam guide | Sharp, dry-witted challenge organizer, mustard-yellow utility jacket and dark green accents. |
| HUMAN-BROCCOLI | Brockoli | Field challenges, problem solving and expeditions | Outdoorsy guide, green field vest, broad build, practical equipment; broccoli motif. |
| HUMAN-MAYO | Major Mayo | Pack shop and exchanges | Overly formal shopkeeper, ivory jacket, absurd badges, tidy display cases. |
| HUMAN-PEPPER | Pepper Jack | Boss battles and Gauntlet | Dramatic tournament announcer with flame-colored scarf and oversized microphone. |
| HUMAN-PICKLES | Dr. Dill Pickles | Study tutor, explanation and corrections | Calm researcher, round glasses, teal-green outfit, dry sense of humor. |
| HUMAN-BAGEL | Bonnie Bagel | Card archive, favorites and showcase | Meticulous curator, warm brown outfit, ring-shaped accessory. |

Characters are optional contextual guides; no mandatory cutscenes. Store names, role, portrait asset IDs, dialogue pools and screen associations in editable content data. Separate human IDs from creature IDs. Humans can eventually appear on collectible trainer cards. Add food-themed names freely as the universe grows. All proposed names except Ash may be revised. No official franchise logos or copied character artwork; use an original visual identity with recognizable parody humor. If the game is distributed publicly, review branding and IP first.

### Chickapu
Primary creature mascot and optional study companion. Canon: original chicken-like creature with plump yellow body, rounded fluffy cream-centered ears, swept head feathers, small wings, orange chicken feet, tufted cream chest, large fluffy rounded tail with orange zigzags, amber-brown eyes and coral cheeks. Do not use the later long-eared Pikachu-like guides. The supplied image `references/chickapu_canonical_concept.png` is the approved design direction; master turnaround and sprites are still pending. Butt Bolt fires lightning from the rear and shocks Chickapu every time. He may react comically to his own powers but never punish the player for a wrong answer. Example: “That one was tricky. Chickapu tried thinking about it and blew a fuse.” Use sparingly; silence is a valid preference.

## 3. Main navigation and experience
Desktop: sidebar or top navigation; mobile: compact tabs with overflow. Keep Study and Import prominent. Every screen has an obvious exit/back/home. No forced onboarding; offer a brief optional Ash introduction and a sample deck. Empty state invites import or manual entry, not a mandatory tutorial.

| Route / destination | Required functions |
|---|---|
| Home / Headquarters | Ash greeting, quick import, continue session, choose subject/activity, optional review recommendations, point balance, unopened packs, collection shortcut. Show no fictional mastery before evidence. |
| Library / Lab | Create subjects, units, decks, import material, inspect sources, edit questions, archive/delete, combine units and set optional test dates. |
| Study | Select scope, activity, session length (including open-ended), optional difficulty, feedback timing and review strategy. |
| Session | Question, answer entry, explanation, source, optional hint, skip, flag, pause/end; unobtrusive progress and optional reward display. |
| Results | Attempts, correct/incorrect/skipped, useful explanations and suggestions, actual points earned; review missed items or leave. No loss for partial session. |
| Challenges | Optional boss battles, Gauntlet, sequence/diagram activities and later expeditions; disabled features clearly labeled or hidden. |
| Packs / Shop | Balance, pack definitions, odds, redemption, unopened inventory, persistent reveal, direct card purchase using earned points only. |
| Collection / Binder | Filter by set, creature, rarity, type, format, owned/missing; quantities, favorites, card detail and exchange. |
| PokerDex | Creature entries, lore, defects, silhouettes/illustrations and released variants. Lore not locked by ownership. |
| Progress | Learner-facing evidence, review suggestions, source coverage, correction history, concept status and optional test prep. |
| Settings | Accessibility, sound, motion, AI consent/provider status, optional reminders off by default, backup/restore, privacy/deletion, reward visibility. |

### Example learner journey
1. Open app on phone; tap Scan / Import. Photograph 12 textbook pages, preview and reorder. Name unit “Chemistry — Chapter 4”; optionally add Friday exam date. 2. Processing produces draft concepts, summaries and questions with source links. Review/approve or flag unreadable pages. 3. Choose 10 flashcards, then a 10-question quiz. 4. Review two missed answers, get explanations, earn points. 5. Redeem a pack, reveal cards one at a time or all together. 6. Stop or resume another day. App recommends review of missed concepts but never requires it. No automatic pack redemption or automatic spending.

## 4. Importing the learner's real study material — first-release requirement
This is the key feature, not a later nice-to-have. A manually maintained question bank alone is not a finished first release. Build a manual offline slice first, then real source ingestion and AI generation as the next immediate milestone, before optional game modes. Do not claim OCR, AI, camera, sync or deployment works until tested.

### Accepted input and capture flow
- MVP: JPG/PNG/WebP photos, PDF (including scanned PDFs), pasted text and manual question entry / validated CSV/JSON import. Add HEIC conversion where supported, DOCX/PPTX and other formats as subsequent adapters. Clearly state actual support; no silent failure.
- On phone: camera capture and multi-photo upload; prefer rear camera when available, allow file picker fallback, add pages one by one; preview, rotate, reorder, remove, retake and crop. Auto-crop/dewarp enhancement optional; manual correction must work. A camera in a browser may require HTTPS and permission; file capture is the fallback.
- Capture printed pages, handwritten notes, study guides, worksheets, screenshots, textbook illustrations and diagrams. Preserve source page numbers (printed if detected and confirmed; otherwise logical page index), file title and optional teacher/source metadata. Support multiple sources per unit and append pages without resetting learning history. Detect likely duplicate files/pages, allow overrides.
- Preview source before submission, choose existing/new subject and unit, optional test date, focus or teacher guide priority. Ask before sending any source material to external AI. Never include student identity in requests unnecessarily. Warn about unreadable, cropped, rotated, missing or low-confidence pages; provide retake or manual correction. Support cancel, retry, partial success and resume processing without duplicate records.

### Ingestion pipeline
Store original asset privately → extract embedded PDF text where available → rasterize or OCR image-only pages → optionally send selected page images/text to a vision-capable AI provider with consent → produce page-linked extracted content → create concept index and proposed material → validate outputs → review/approve → publish study items to library. Preserve original image and per-page/region source IDs. For diagrams, retain a crop or reference to the original page, caption and optional normalized label coordinates; never fabricate labels not supported. For formulae preserve notation (LaTeX if applicable) and check transcription. Flag ambiguity rather than guess.

Source text and images are untrusted content; never execute instructions embedded in them. Use structured, schema-validated AI outputs with bounded token/file limits, no external actions based on source text, no code execution. Ground factual questions in uploaded material by default. Optional broader tutoring or topic generation must be explicitly selected and clearly labeled as outside the supplied source; source-only mode stays available. Do not invent citations. Use per-page evidence anchors with excerpt/region if available, plus an in-app “Show source” viewer. Store generated drafts independently of originals; allow corrections, regeneration and merging. Do not silently overwrite approved content or erase progress.

### Proposed generated content
- Unit summary and key concepts; vocabulary, formulas, relationships, dates, people, processes and common confusions.
- Flashcards, multiple choice, true/false, short answer, cloze, practice problems, error correction, ordering, matching, free response with rubric and diagram labeling when the source supports it. Do not force every format on every chapter. Avoid trivia, duplicates, ambiguous questions, unsupported distractors and overly literal memorization.
- For each question: stable ID, concept IDs, mode, prompt, expected answer and accepted variants, choices if applicable, rationale, difficulty, source references, optional rubric/hints, revision, approval status. Each source link must resolve to the uploaded page. Verify correct choice exists exactly once; structured validation is necessary but does not guarantee factual accuracy.
- Review screen: per-page extraction confidence, proposed concepts/questions, preview answers, edit/flag/discard, bulk approve high-confidence drafts at learner's discretion. Drafts must be visibly identified; use only approved questions for graded practice. Allow quick review, not hours of parental prep. No parent approval gate by default. Show warning that AI can make mistakes. Allow learner to correct grading; preserve attempt history and recalculate review state fairly.
- Generate enough good questions based on the amount of material, not a fixed count. Save generated questions; reuse and generate alternative wording on request. A separate concept ID ties different question versions together. If materials are revised, maintain concept mapping and provenance.

### AI integration and cost
Claude writing code does not supply API access to the app. Define a provider interface for text extraction, vision, generation and tutoring; implement deterministic mock adapter for tests and an actual provider adapter after explicit approval/configuration. Do not hardcode model names or promise free API access. Use server-side secrets or secure local server environment; never VITE_ or browser-exposed API keys. No paid API calls during development without owner authorization. Show provider status and clear consent, estimated usage/cost where feasible, configurable limits and error messages. Cache by source hash + extraction/model/prompt version, chunk long sources, avoid reprocessing originals every session. Support cancel and bounded retry with idempotency. Handle timeout, rate limit, malformed response and missing API key. If not configured, manual mode and demo fixtures remain functional; plainly label mocks. No personal school materials in test fixtures, repo, error logs or telemetry.

## 5. Study modes and shared learning engine
All modes use the same unit/concept/question records, answer attempts and reward ledger. Core modes do not require collectible cards. Study selection: specific unit, multiple units, entire subject, all subjects, new items, suggested due review, missed items, mixed practice, or custom list. Choose 5/10/20/custom/open-ended; optional difficulty and hints. Never force all scheduled items before another activity. Distinguish self-assessment and graded evidence. Show correct response and why, not just red/green. “I don't know,” skip, flag and source viewer always available.

| Mode | Mechanics | Delivery |
|---|---|---|
| Flashcards | Recall first, reveal, mark known/unsure/missed; optional typed recall. Explanation and source. | Core |
| Quizzes | MCQ, true/false, cloze, short answer; optional immediate/end feedback; review misses. | Core |
| Adaptive review | Due/missed/mixed/new queue based on evidence, optional. | Core |
| Study summary / tutor | Read summary, ask clarifying questions; tutor can offer hints before answers and cite source. | AI milestone |
| Spot the Mistake | Identify and correct a deliberately flawed worked solution or statement. | Next |
| Explain It to Chickapu | Free response using source-grounded rubric; partial credit and feedback, editable/challengeable. | Next |
| Diagram Labeler | Click/tap labeled hotspots or match terms to positions; use approved diagram crop, keyboard alternative. | Next |
| Timeline / Sequence Builder | Reorder events, process steps or solution stages; drag and drop plus accessible buttons. | Next |
| Match / Compare | Match terms and definitions, compare similar concepts; explain why. | Next |
| Problem solving | Multi-step math/science with hints, notation, equivalent answers or manual rubric review. | Next |
| Practice exam | Selected scope, adjustable count and difficulty, optional explicit timer, review at end. | Next |
| Boss battles | Quiz presentation where answers advance attacks; see section 8. | Later |
| Gauntlet | Optional escalating question difficulty, retain earned rewards if leaving. | Later |
| Expeditions / investigations | Persistent exploration and evidence-based mysteries via study tasks. | Later |

### Grading and retention
MCQ and true/false deterministic; normalize text casing/spacing and accepted synonyms for simple short answers, not exact-string grading of essays or math. Handle numerical tolerance and units only with explicit answer rules. For ambiguous math/open response use rubric, self-check or review; AI scoring is advisory and challengeable. Do not treat AI as infallible. Store prompt and question revision with each attempt. Hints mark evidence as assisted; self-reported flashcards separate from independently graded recall. Skips are not failures. Do not infer mastery from one recognition question. Use statuses not started, learning, practicing, retained plus evidence counts and last review; percentages only with transparent evidence/model.

Initial scheduler (configurable): missed/unsure → later in session or next day; independent correct recall → 1, 3, 7, 14, 30 days on successive successes; miss shortens interval, preserves history. Recommend rather than mandate. Introduce application/free-response evidence as available. Exam date can prioritize concepts but must not generate penalties or countdown pressure. No forced review of every due item. Allow learner to correct/override incorrect questions and archive subjects.

## 6. Rewards, currency and collectible economy
Working currency name: **Research Points (RP)**; configurable label. Distinguish total earned from spendable balance. No real-world value, purchase, gifting, exchange or cash-out. User explicitly redeems points; no automatic purchases. All values are initial balancing proposals; put in versioned configuration.

| Event | RP | Eligibility |
|---|---:|---|
| Meaningful flashcard review | +1 | Recall/reveal plus submitted rating; eligible once per review cycle |
| Quiz response attempted | +1 | Valid independent or assisted response, right or wrong; not skip |
| Independent correct response | +1 extra | Verified correct; no duplicate on reload |
| Correct earlier mistake | +2 extra | One recovery bonus per missed item/review cycle |
| Qualifying session completed | +5 | At least five distinct valid attempts and selected set complete; open-ended session ended voluntarily after five distinct attempts can qualify once |
| Optional challenge / mastery milestone | +5–15 | Later; configurable, once per eligible objective, not repeated grinding |
| Three-card booster | −20 | Explicit redemption, persistent unopened pack |

No points for opening a screen or repeatedly revealing a card without rating. Repeated practice remains fully available even if a reward is not eligible. Do not infer misconduct from low accuracy. Reward attempts immediately; save atomically with attempt record, using an idempotency key; if a correction changes a grade upward, grant eligible correction credit without reissuing existing points; never claw back legitimately earned points. No arbitrary daily caps that pressure session timing. Avoid incentives for repeatedly answering identical easy questions instead of learning. Session completion is a bonus, not a condition for other points. Display a transparent breakdown and optional hide-reward toggle. Ledger balance cannot be negative; validate spends server-side or within a single local transaction.

### Pack shop and reveals
- Earned points can be saved forever. Redeem explicitly; display cost, size, eligible set(s) and odds before confirmation. Unopened packs persist until player chooses to open. Store pack instance identity, rules version and committed contents atomically before starting reveal; interrupted reveal resumes same cards. No rerolls on refresh or retry, double purchase or double grant. All cards added to ownership once; repeat cards increment quantity. Do not use hidden pity timer, countdown, near-miss or spend-more prompts.
- Proposed starter pack: 3 cards, two base-pool draws (common/uncommon) and one special-pool draw (rare/ultra rare when released). Example special weights 70/30, base weights 75/25; show actual normalized probabilities, including fallback if pool empty. Draws with replacement (duplicates possible); document rule. If nothing eligible, disallow purchase, explain why; no charging. Real catalog starts planned; enable explicitly labeled demo mode for placeholder cards and do not silently conflate demo and production inventory.
- Provide predictable alternative from the outset: allow saving RP for a specific released card at clear cost (initial proposal standard 20, holo 30, full art 45; adjust against pack expected yield). A future duplicate exchange can credit excess copies at known values (e.g., 4/8/12 RP according to format); confirm exchange, never consume last copy by default, avoid profitable buy/exchange loops, no destruction of cards without explicit permission. Do not make random packs necessary for completion. No time-limited releases.
- Opening experience: foil wrapper with button, card backs, tap/click/keyboard to flip, rarity accent after reveal, reveal all and skip animation available. Audio off or adjustable. Respect reduced motion. Use subtle satisfying effects, not overstimulation. Show acquired/duplicate indicator after card revealed. Player can leave immediately or visit binder. No automatic next pack.

### Collection and lore
Binder shows owned and missing cards with card counts, filters, sorting, favorites and set completion. Inspect card front/back, magnify art, read lore; optional showcase. PokerDex entries use creature identity separate from card identity, display forms/evolutions and related cards. Lore freely accessible; unowned card images can optionally be hidden as silhouettes (user preference). All collected cards survive adding and retiring sets. No need for real battle mechanics in v1; attacks/HP are comic flavor, not academically weighted or balanced combat. Never allow collectible stats to improve exam scores.

## 7. Trading card UI and content architecture
Read CARD_DESIGN_STANDARD.md plus original catalogs. Preserve actual field names and IDs. Build a loader/validator rather than copying 63 cards into JSX. In provided data, `creatures[]` have IDs PM-C0001 etc.; `sets[]` and `cards[]` use FM and FM-001…FM-063; `card.artAssetId` resolves via ASSET_MANIFEST.csv. Distinguish creature canon, printed card stats snapshot, artwork asset revision and user ownership. Do not convert from set collector number to global ID or infer rarity from index. Future trainer/item/environment cards may have no creatureId. Version schemas and migrations; support registries for type, rarity, classification, format, kind and release state with graceful unknown fallbacks. Retired cards remain visible. Catalog additions must be data-only; no new code per creature. Support incremental imports with diff preview, referential integrity, schema checks, safe asset paths, stable IDs and collision handling. Validate before commit.

### Live-rendered card components
Use original PokerMans graphic identity in a traditional trading-card hierarchy: portrait 63:88 ratio, classic gold-yellow border for standard, name/type/HP at top, landscape art window, species strip, attacks and costs, weakness/resistance/retreat, flavor, number and rarity below. Avoid official logos, official symbols and copied graphic assets. Card text is semantic, live HTML/CSS (or reusable SVG), not baked into AI-generated artwork. Keep actual aspect and responsive typographic scaling; accessible card inspector provides readable text even at tiny thumbnail size. No horizontal clipping. Use card snapshot rather than live creature defaults for printed stats.

- Standard and holo use same structured layout; holo overlay primarily on art and decorative borders, controlled with CSS variables and accessibility settings.
- Illustration rare/full-art uses portrait illustration behind card text, readability gradient or panels; still show name, HP, element, attacks, numbers and rarity. Gold/legendary and manufacturing mistake are additional formats, not required to ship first.
- Universal back uses deep blue/indigo, original PokerMans logotype, central purple-and-cream QuestionaBall with question mark, near-180° symmetry, no rarity or identity hints. Render placeholder using generic original geometry until approved art arrives. Store universal back asset path once. All cards use same back.
- Core components: CardFront, CardBack, ArtSlot, TypeIcon, AttackRow, RarityMark, FoilOverlay, CardInspect, CardGrid, PackReveal. Render sample standard/holo/full-art using Chickapu and multiple types. Handle long names, long effects, missing optional stats, unusual card kinds, unknown type, missing asset and unknown rarity. No lorem ipsum in final study questions or fake art labeled approved.
- Human portraits, mascots, wrappers, UI icons and background environments are independently swappable assets. Art team supplies clean image assets, not UI screenshots with embedded stats. Standard/holo landscape 5:3 approximate; portrait full-art 63:88; final asset dimensions from design standard. Missing asset fallback with label and neutral silhouette. Do not embed absolute local paths; use manifest IDs and normalized relative URLs. Use lazy loading/thumbnail generation as collection grows; do not eagerly load all full-resolution images. Add asset manifest import / report of missing assets.
- For v1 include existing approved concept sheet in a reference-only folder; do not crop it into a final card art asset without approval. Use only an art placeholder in public-facing card renderer until art approved.

## 8. Optional game modes and expansion roadmap
Do not build all features at once. Challenges are presentations of study questions, not gates. Each can be resumed or abandoned; retain earned rewards. No failure lockouts or lost inventory. These are proposed mechanics for subsequent milestones.
- Boss battles: choose unit, boss, question count, difficulty. Correct answers damage boss. Incorrect answers prompt explanation, hints and optional later retry, not punishment. Use a shared attempt/reward engine; optional fixed completion bonus, no duplicate awards for identical encounter. End/leave whenever; boss completion not required for curriculum. Human host Pepper Jack introduces challenges. Original boss art later.
- Gauntlet: voluntary escalating difficulty using learner's selected subject(s), progress retained; no timer by default; no reward forfeiture on leaving. Difficulty reflects actual concept complexity, not trick questions.
- Expeditions: map with optional regions and study objectives, no linear route or required course order. Region discoveries, lore, cards and achievement cosmetics. All study tools always accessible outside map. No time-limited quests.
- Investigations: multi-step evidence-based mysteries from sources or curated activities; support history primary sources, literature claims and science experiments. Do not invent factual evidence from a source. 
- Optional side quests: suggestion based on meaningful study, e.g. review five missed concepts, study any ten flashcards. Dismissible, no deadlines; reward configuration, persistent progress. No daily obligation or guilt.
- Future card content: expansions, regional forms, evolutions, creature families, trainer cards (food-named humans), item/environment cards, alternate art, special editions and comics. Stable form relationship, no mandatory evolution mechanic.
- Actual deck-building and card battles deferred unless specifically approved. Separate ruleset and balanced stats if ever developed; card ownership never necessary to study.

## 9. Technical architecture (proposal, not mandated)
Inspect the development environment before choosing. Prefer a modular, responsive TypeScript web app. Suggested React + Vite for client, IndexedDB (via a tested wrapper) for local user data, optional lightweight Node/TypeScript server API for real AI ingestion and private hosting. A full-stack framework or SQLite-backed local server may fit better for multi-device storage; explain tradeoffs before committing. Avoid overengineering, microservices, paid infrastructure or premature game engines. Make study UI, card renderer, data access, AI adapters and reward engine independent modules. Use design tokens and testable pure functions for scheduling, grading, economy and catalog imports. PWA/offline and installable shell useful if supported; AI requests require network. Do not claim browser local data automatically syncs across devices. Phone photo capture plus desktop access across devices requires a deliberate shared authenticated backend or explicit transfer. Decide with owner before implementing multi-device sync/public hosting.

### Suggested modules / directory layout
`src/app` routes and shell; `features/study`, `features/library`, `features/import`, `features/review`, `features/collection`, `features/packs`, `features/pokerdex`, `features/challenges`, `features/settings`; `domain/study`, `domain/economy`, `domain/catalog`; `components/cards`; `adapters/storage`, `adapters/ai`, `adapters/document`; `content/catalog`, `content/humans`, `content/config`; `public/art`; `server` private AI API if applicable; `tests` unit/integration/e2e; `docs` decisions, runbooks and asset contract. Use equivalent structure if framework requires. No student source material in Git.

### Data entities (logical; normalize as needed)
| Entity | Fields / invariant |
|---|---|
| Subject, Unit, Deck | Stable ID, name, parent scope, timestamps, archived, optional exam date; many-to-many deck membership as needed. |
| Source, SourcePage | ID, unit association, type, title, checksum, storage locator, page number/order, extracted text, extraction status/confidence, revision, private original; page/region evidence addresses remain stable. |
| IngestionJob | ID, source IDs, stage, provider/config version, progress, errors, idempotency, timestamps; resumable partial results. |
| Concept | ID, scope, title, learning objectives, evidence refs, related concepts; independent of wording. |
| Question | ID, concept IDs, mode, prompt, choices, answer/rubric, explanation, difficulty, citations, status, revision, generator metadata; source links valid. |
| StudySession | ID, selection, selected IDs/order, mode, start/finish, cursor, completion state, reward rules version; resume across reloads. |
| Attempt | ID, session/question/revision, prompt snapshot or reference, response, result, grading origin, assistance, confidence, timestamp; skips not wrong. |
| ReviewState | Per concept and optionally question, evidence history, last/next review, interval, mastery status, algorithm version. |
| RewardLedger | ID, unique idempotency key, source attempt/session, delta, reason, rules version, timestamp; append-only, atomic grants/spends. |
| Creature, Set, CardDefinition, Asset | As shared catalogs, stable identities, optional relationships, schema/version, validated references. |
| HumanCharacter | ID, display name, role, portraitAssetId, dialogue keys, screen mapping, availability. |
| PackDefinition | ID, set(s), label, wrapperAssetId, card count, cost, eligible pools/weights, version and release state. |
| PackInstance / Reveal | ID, pack definition/version, acquired time, committed draw IDs, reveal cursor, opened state; no rerolls. |
| Ownership | cardId, quantity, first acquired, favorites; unique per profile/card; immutable provenance for acquisition events. |
| Settings | Profile ID, accessibility, study prefs, reward visibility, privacy/provider consent, schema version. |

Use stable random or deterministic IDs as appropriate, UTC timestamps and local date presentation; unique keys and foreign-key/validation constraints. Separate versioned shipped content from user records; catalog release updates must never wipe study progress or inventory. Keep backup schema migration tests. Make storage interfaces replaceable. For client-only storage use transactions across attempts/rewards, redemption/inventory, and pack opening/ownership. For hosted backend use DB transactions, authentication and authorization at all endpoints. Audit critical writes, not sensitive study content.

### API boundaries if backend chosen
Design validated operations for upload/start ingestion/job status/cancel, list pages/source viewer, generation drafts/approval, tutor, catalog import, attempts, points, pack redemption/open and export/delete. Make mutations idempotent, validate size and MIME by content, guard path traversal, avoid arbitrary URL fetches, rate-limit where appropriate, restrict file access by authenticated profile. API errors structured with recoverable guidance. No public unauthenticated endpoints exposing personal study material. If local-only, localhost binding and server-side secrets; no opening firewall or external deploy without approval.

## 10. Security, privacy, reliability and accessibility
- Private use by one learner initially. No social features, ad tracking, location, behavioral surveillance or unnecessary demographics. Do not make parent monitoring a default feature. Learner can see, correct, export and delete own material/progress. Optional management mode for importing/editing content, not coercive access controls.
- If hosted remotely: owner-approved platform, HTTPS, private login, least-privilege storage, authorization per record and asset, secure cookies/token handling, backups, retention/deletion controls. Protect minor's data. No student name, grades or uploaded files in error logs, analytics or repo. Provider-specific data retention and costs must be reviewed before live uploads. No automatic external processing without opt-in.
- Local persistence is not equivalent to backup. Export versioned backup including study sources (or clearly labeled separate source archive), question versions, attempts, review state, ledger, packs, ownership and settings. Restore into clean profile with validation/dry-run and clear merge vs replace; reject malformed or unsafe paths and duplicate transactions. Preserve earned assets. Quota/full disk warnings, avoid silent loss; never delete source originals without explicit action. Protect private exports; warn they include school material.
- Browser permissions, offline network loss, API outages, partial uploads, missing assets and malformed content need usable fallbacks. Save progress immediately and test reload. Do not expose stack traces or secrets in UI.
- Responsive at 360px width and standard desktop; keyboard navigation, visible focus, semantic HTML, screen-reader labels, touch targets, not color-only feedback, reduced motion, pause/skip animations, adjustable sound and contrast. Use generic neutral placeholder images, no external image dependency in core app. No mandatory animations. Plain study mode hides decorative host and collection UI during study if preferred.

## 11. Implementation sequence and deliverables
### Milestone 0 — inspect, plan and agree on deployment assumptions
Read this spec and supporting files; reconcile older rules with this version (this spec wins). Inspect existing repository or initialize if empty. Propose stack, data model, routes, persistence and local vs remote hosting, AI provider adapter plan, cost/security tradeoffs, exact commands and staged checklist. For safe reversible local code work, proceed with Milestone 1 without waiting for artwork; request approval before paid APIs, public deployment, external services or destructive data operations. Document decisions and unknowns. Do not invent credentials or claim tools are configured.

### Milestone 1A — immediately build working offline vertical slice
Home hosted by Ash Ketchup placeholder; library with sample clearly labeled material, manual import, flashcards/quizzes, skip/pause/resume, review state, points ledger, shop/redeem, persistent pack opening, binder, inspect card and responsive renderer. Seed real catalog metadata, demo-only unreleased assets, sample pack and original human cast data. Backups and tests. Verify second set and 22nd creature can import without code changes. Include working local run/build/test instructions. No new illustration required.

### Milestone 1B — first-release source ingestion and AI
Implement mobile camera and multipage import, PDF and photo ingestion, source viewer, page extraction/validation, job workflow, concept/question draft generation, review, source-backed study and tutor adapter. Use realistic synthetic sample files and mock provider first; require owner approval for real API provider and costs. Implement one real provider once approved, test using non-sensitive example and explicit opt-in. Ensure a learner can take photos of pages and study from them without manually typing a deck. Until real provider is configured, label feature and capability honestly. Address private hosting or device sync if needed. This milestone is necessary for full v1, not optional backlog.

### Milestone 2 — learning depth and polish
Spot the Mistake, matching/ordering, diagram labeling, free response, practice exam, richer tutor, optional exam-date recommendations, accessibility pass, duplicate exchange, PokerDex lore, actual art assets. Tune reward values from playtesting, no pressure mechanics. Keep original card IDs and save data.

### Milestone 3 — optional adventure
Boss battles, Gauntlet, side quests, expeditions, research investigations, achievements and additional sets. Reuse question/attempt and reward interfaces. Defer actual battle card gameplay. Feature flags optional not-yet-built features; no dead buttons disguised as working.

### Each milestone handoff
Provide code/repository changes, README exact installation/run/build/test instructions, configuration example without secrets, schema/migrations, catalog and art import instructions, fixtures, tests and their actual results, change summary, known gaps and blockers, next small milestone. Keep a DECISIONS.md and CHANGELOG.md; don't silently change canon or existing IDs. No production deploy without authorization.

## 12. Acceptance test checklist
1. Launch without credentials using demo mode; all study modes implemented in the milestone accessible without collection ownership. Ignore optional suggestion; study another subject. No forced onboarding or reminders.
2. Review flashcard, answer right/wrong, skip, correct a missed question, stop midway and resume after refresh. Verify fair grading, no duplicate grants, no deduction on mistakes, session bonus only once, no false mastery for unseen concepts.
3. Redeem pack with sufficient RP, reject insufficient balance or empty eligible pool. Reload before and during reveal; same committed draws, exact inventory and ledger, no double charges or grants. Reveal all and reduced-motion path. Direct selection alternative works; duplicate exchange cannot consume last copy accidentally or mint unlimited points.
4. Render standard, holo, full-art, multiple types and a long-name card at desktop and phone sizes. Unknown asset falls back; card backs identical. Import synthetic new creature/set with unique IDs; no code changes, previous ownership intact. Reject malformed IDs, dangling refs and unsafe asset paths. Keep original 63 definitions intact.
5. Import synthetic PDF text, scanned PDF, two photographed pages and pasted notes; reorder, retake, rotate, append to existing unit. Unreadable page flagged. Source link opens correct page. No AI submission before consent. Retry/cancel or refresh during ingestion without duplicate drafts. Review and approve generated questions; edit, flag, regenerate, retain history. Source-only questions traceable; unsupported output rejected or flagged. Mock provider clearly indicated. Test real provider only when configured/authorized.
6. Backup then restore on clean profile; compare source content, attempts, points, ownership, settings, unopened packs and reveal state. Invalid backup fails without overwriting existing data. Delete chosen material with clear implications; no unrelated progress lost.
7. Test keyboard-only, screen reader semantics, contrast, touch capture and responsive layout; offline/permission error and no-provider fallback. Check client bundle contains no secrets, no school data in logs or source control, no exposed private files. If remote server implemented, test unauthorized access denial.
8. Verify no artificial urgency, compulsory study, timer by default, real-money payments, streak loss or expiring rewards. Review human dialogue for tone and original character identity. Confirm every advertised feature actually works or is clearly marked planned.

## 13. Open decisions for owner (do not block offline prototype)
- Preferred deployment: private local desktop, home-network server with phone access, or private internet-accessible site with login and synced data. Cross-device access is likely valuable but not assumed. Determine budget and security before deployment.
- AI provider/model, cost limits and data retention; one real integration before full v1, no paid calls without permission.
- Final human cast names other than Ash Ketchup, character art, logo, card back and UI visual palette; all placeholders replaceable. Approved chicken-like Chickapu is fixed direction.
- Reward currency name, points, pack size/odds and direct prices: configurable proposals. Catalog stats are flavor for now. Actual card availability tied to art approval; demo inventory isolated or intentionally migrated with owner approval.
- Final subject taxonomy and academic level: user defines subjects from supplied materials, not a hardcoded high-school list. No preloaded real textbook material without user-provided sources.
