# Changelog

## Unreleased

### Added
- **Ready-made question sets.** The admin page has a **Question sets** tab: add a set file, look through its questions, and send it to chosen players. The questions go straight into the player's subject and units the next time they open PokerMans, with no Claude use and no cost to the site's budget. A corrected copy of a set updates its answers and keeps the player's progress and edits. `npm run add-set -- file.json [--local|--live] [--to "Name"]` checks, adds and sends a set. Migration `0008_question_sets.sql`.
- **Review questions with no answers get answered.** The answer comes from the player's notes when it is there, otherwise from general knowledge for the grade, and every answer says where it came from. A key uploaded later is matched to its questions and corrects them.
- Questions that depend on a graph, table or diagram show that picture from the page.
- **Picture practice joins the unit by itself.** After an upload, every Training Ground pack the guide's pages clearly cover (maps, diagrams, the periodic table, graphs, timelines: up to 5) is added to the guide's unit and comes up in its flashcards, quiz, practice test and adaptive review. The first 5-card round includes up to two picture cards. Matching runs on the device. Big pictures (50 states, 118 elements) use the items the guide names when it names five or more. The guide's page and the unit's page list what was added, with **Remove** (later uploads don't add it back); guides uploaded earlier get one-tap **+** buttons instead.
- **Put-in-order questions.** The Training Ground's order puzzles (Texas eras and Revolution, Six Flags, Earth's layers, planets, Moon phases) are now study questions too, in the quiz, practice test and review.

### Changed
- **Big uploads.** Long notes are split into units, read in parts, and pause at the daily Claude limit, then carry on later instead of being cut short.
- The quiz includes click-the-picture and put-in-order questions as they are. In flashcards, tapping the picture answers and flips the card.
- Short rounds take turns between picture questions and the guide's own, so a big map doesn't crowd the guide out.
- Click-the-picture answers are no longer offered as wrong choices in multiple-choice questions (they showed internal names).
- Refreshing during the first round after an upload keeps you in the round (the address was switched back to the guide's page).

### Added (earlier)
- **Admin: send study material.** Each player's admin page has **Send study material**: pick a subject (with their existing subjects suggested), an optional unit and message, and the files (the same kinds a player can upload, up to 20 files of 30 MB each). The files wait on the server until that player next opens PokerMans; their device then adds them to the library like their own upload (unit "Added for you" when none is given) and writes questions the same way (by Claude when it's set up). A brand-new player also gets the quick 5-card first round. The server deletes its copy as soon as the device confirms it arrived. The admin page lists what was sent and whether it arrived, and an upload that hasn't arrived can be cancelled. Migration `0007_material_drops.sql`.

## 0.10.0 — 2026-12-05

### Added
- **A one-step first visit.** A new player sees one sign, "Welcome! Study to win cards and booster packs!", and one big **Upload study material** button. It asks only "What subject?" (with Math, Science, History, English and Spanish as quick picks), then takes photos or files. The pages go into that subject under a unit called "My first upload", to sort out later.
- **The first round starts early.** Questions go into play batch by batch (the first batch is one page), and a 5-card flashcard round opens as soon as 5 are ready, while the rest keep being written in the background. The home screen shows "Still writing … questions" until they're done. With fewer than 5 questions in all, the round uses what there is.
- **Claude writes the questions** in the welcome flow when the player is signed in and Claude is set up (owner decision). The welcome screen says so before anything is sent; otherwise it says the on-device generator (not AI) is used.
- **Achievement cards.** A new release state, *earned*, for cards that never appear in packs, the shop or exchange. The first is **Gloatengo** (PM-C0022, ghost, "Trophy Spirit"), card **ACH-001**, given once for finishing a first study round: "🏆 New achievement: You just finished your first study session." It appears after the round with **Awesome!** and **See my binder**. The admin can also gift earned-only cards. New catalog bundle `achievements-1`; Gloatengo's turnaround sheet (PM-C0022-MASTER) and the ACH-001 card art are installed.
- **Second visit: test dates.** On a later visit, a player who hasn't added any dates gets a dismissible "When are your tests?" box linking to units and dates.
- **Admin: Reset progress.** On the admin page, each player has **Reset progress** (type the name to confirm). It removes the player's online game, uploaded files and unopened gifts, and every device of theirs clears its local game the next time it connects; an old copy can't be uploaded back. Name, PIN, sign-ins and gift alerts stay. Migration `0006_reset_epoch.sql`.
- Art: card art for Squirtleak (FM-003, FM-024, FM-045), Jigglypoot (FM-005, FM-026, FM-047) and Mewtoo (FM-009, FM-030, FM-051), plus Psyduh's holo (FM-028), which releases those ten cards. Every card of the nine approved creatures is now released (27 cards). Also turnaround sheets for Squirtleak and Jigglypoot (revision 2, the owner-approved designs) and Mewtoo for the PokerDex.
- Art: common cards for Gengrrr (FM-010), Geodud (FM-012) and Onyxpected (FM-013), which releases those three cards, plus their turnaround sheets for the PokerDex (Gengrrr is the owner-approved revision 2 with stubby legs).
- Art: holo cards (FM-031, FM-033, FM-034) and full-art cards (FM-052, FM-054, FM-055) for Gengrrr, Geodud and Onyxpected, which releases those six cards; all nine cards of these three creatures are now released. Type icons for psychic, fighting, rock and ice (shipped at 128 px like the others); ghost, normal, dragon, air and neutral still use the drawn glyphs.
- Art: type icons for ghost, normal, dragon and neutral (only air still uses its drawn glyph), rarity icons for uncommon, legendary and error (every rarity now has art), and a new app icon (QuestionaBall on teal) for the home screen and browser tab. Two new holo textures: full-art (illustration rare) cards now shimmer with a pastel cosmic sheen and legendary cards with sparkles; ordinary holos keep the rainbow foil.
- Art: PokerDex turnaround sheets for Machump, Eevee'tually, Abra-caduh, Diglettuce, Meowthwash, Laprascal, Slowbruh, Butterfreezer and Dragonmight (owner-approved 2026-12-06). Their cards are still to come.
- Art: Machump's common card (FM-011), which releases it.
- Art: 25 more cards (FM-014–021, FM-032, FM-035–042, FM-053, FM-057–063): standard, holo and full-art cards for Eevee'tually, Abra-caduh, Diglettuce, Meowthwash, Laprascal, Slowbruh, Butterfreezer, Dragonmight and Machump. 62 of 63 cards are now released; only FM-056 still waits for art.
- Art: Eevee'tually's full-art card FM-056 (hiding behind an enormous restaurant menu). All 63 cards are now released.
- Art: Major Mayo, Misty Mustard and Pepper Jack portraits; six booster pack wrappers; expression and power sheets for Charblunder, Squirtleak, Bulbasore, Jigglypoot, Snorelax and Psyduh in the PokerDex; the air type icon.
- Art: new backgrounds: league arena (Challenges), tutoring room (Progress) and a trailhead camp (Study setup).
- Chickapu now appears with his lines: confused after a missed answer, happy on the results screen.
- Shop: the "cards finished" count no longer includes achievement cards, which can't be won from packs.

### Changed
- **The home screen has two jobs:** *Study what you've set up* (continue a round, **Study everything coming up** (or **Study everything** when no dates are set), or one subject) and *Upload more study material*. The collection, shop, binder and the rest live in the side bar and menu; a line links to unopened packs. The optional intro and suggestion panels are gone.
- Study links can name several units (`unit=a,b`).
- Page reading moved to shared modules (`readFiles.ts`, `readers.ts`) used by the import page and the welcome flow.

## 0.9.2 — 2026-12-05

### Added
- **Admins can gift single cards.** The Gift dialog on the admin page gets a third option, **A card**: search by name, number or rarity, see the card, choose 1–10 copies, and add a message if you like. Each copy reaches the player as a one-card gift pack that they open, so the card stays hidden until it's revealed. Unreleased (planned) cards can be chosen too; they arrive only while the player is in demo mode, and otherwise wait until the card is released. A waiting gift can be cancelled from the player's page, as before.
- Database migration `0004_card_gifts.sql` (the gifts table gains a card column and allows the new gift type).
- **Scheduled gifts.** Any gift (RP, packs or a card) can be sent **Now** or **Later** at a date and time (up to a year ahead). A scheduled gift stays hidden from the player until then; the admin's gift list shows "scheduled for …".
- **Gift alerts on phones and computers** (Web Push). A signed-in player can tap **Turn on gift alerts** under their name. When a gift is ready, their device shows "🎁 A gift is waiting!", right away for gifts sent now, and within about 10 minutes of the time for scheduled ones (a Cloudflare cron runs every 10 minutes). On iPhone this needs iOS 16.4 or later and PokerMans added to the Home Screen; the app says so. Alerts carry no content at all (the message is fixed on the device), are only ever about gifts, and stop on that device when the player signs out. The admin's player list shows 🔔 for players with alerts on.
- An app manifest (`manifest.webmanifest`, icons 192/512) and a service worker (`sw.js`) that only shows alerts and caches nothing.
- Migration `0005_push_and_scheduled_gifts.sql` (gift send time and alert time; a table of alert subscriptions). New optional secret `VAPID_KEY`; without it, alerts are simply off.

- Art: card art for Bulbasore (FM-004, FM-025), Napocalypse (FM-006) and Magiflop (FM-008, FM-029), which releases those five cards into packs and the shop (12 released cards in all). Also turnaround sheets for Napocalypse (PM-C0006-MASTER) and Magiflop (PM-C0008-MASTER), shown on the PokerDex once a player owns all of that creature's cards.

- Art: full-art cards for Bulbasore (FM-046), Napocalypse (FM-048) and Magiflop (FM-050), and Napocalypse's holo (FM-027), which releases those four cards.

- Art: Psyduh's full-art card (FM-049), which releases it.

### Changed
- Gifts now come from the game, not "from the admin": RP shows as "A gift" in the points history, and a gifted card arrives as a "Gift card" pack.

## 0.9.1 — 2026-12-05

### Changed
- **Snorelax is now Napocalypse** (owner decision, 2026-12-05): creature PM-C0006 and its cards FM-006, FM-027 and FM-048. IDs are unchanged, so cards players already own show the new name.

### Added
- Art: Psyduh's standard card (FM-007), which makes it a real prize. Also turnaround sheets for Psyduh (PM-C0007-MASTER) and Bulbasore (PM-C0004-MASTER, revision 2: the owner-approved red, head-cold design; the green revision 1 was never installed). The sheets show on the PokerDex once a player owns all of that creature's cards.

## 0.9.0 — 2026-12-05

### Changed
- **Flashcards are a card you flip.** The front shows the question; tap the card (or **Reveal**) to flip it to the answer, then pick **Got it!**, **Unsure** or **Missed it!** and the next card comes up. The optional "type your recall" box is gone.
- **Flashcards default to All** of the chosen cards (a new "All (N)" length), so a first round gives a baseline of what you know and what you miss. Quiz and Adaptive review default to 10, the Practice Test to 20.
- **Missed cards come back more often.** Flashcard rounds start with the cards you missed last time, then ones you were unsure of, then cards not seen yet, then the rest (most-often-missed sooner). Cards missed last time are shown a second time at the end of the round, and a card you miss now comes back once later in the same round.
- **Quiz is multiple choice only.** Fill-ins, short answers and short cards become multiple choice, with wrong choices from your own material. The separate "Multiple choice" activity is gone (old sessions open as a Quiz).
- **New: Practice Test**, the extra challenge: every kind of question mixed — multiple choice, true/false, fill-in-the-blank and short answers you type.
- "Review these now" on the results page retries the missed questions the same way (flashcards as flashcards, and so on); "Retry missed" on the home page uses Adaptive review.
- **Flashcard points taper off** (rules `rewards-2`), so flashcards can't be farmed but always pay something. Only the first review of a card in its review cycle counts (as before). In one day, the first 20 cards earn 1 RP each, cards 21–60 earn 1 RP per 2 cards, and after that 1 RP per 5 cards. The flashcard session bonus (+5) is paid once a day. Quiz, Practice Test and review points are unchanged.

## 0.8.1 — 2026-12-05

### Added
- **More kinds of study material.** Scan / Import now takes slide decks (PowerPoint PPTX; Google Slides and Keynote can export PPTX or PDF), Word documents (DOCX; Google Docs and Pages can export DOCX or PDF) and text files, along with photos and PDFs. They're read on the device; nothing extra is uploaded.
  - A deck gives one page per slide, in the deck's order, with its speaker notes. A slide that's mostly a picture keeps the picture, and Claude (or the on-device reader) reads it while making study material.
  - A Word document is split into pages at its page breaks (or about every 3,000 characters).
  - Older .ppt and .doc files get a message to save them as PPTX, DOCX or PDF first.
  - Pages that are mostly a picture with only a scrap of text (a scanned PDF page with just a page number, a picture slide) are now read too.
- **Reports Claude can't fix come to you.** If a reported question can't go back to Claude (Claude is off or out of budget, the question was edited, or there's no page to check it against), or Claude's rewrite fails the automatic check, the report goes to the new admin **Inbox**. It shows the question, its answer, the reason, and why Claude couldn't handle it. Questions players wrote themselves stay with them. Only that question is sent, never the page.
- **Feedback button** under the player's name in the sidebar. Players type an idea or problem (up to 2,000 characters) and it goes to the admin Inbox with their name. Limit: 20 messages per player a day. Inbox items can be marked done or deleted, and are removed with the player.
- Art: Charblunder's turnaround sheet (PM-C0002-MASTER, owner-approved). It shows on Charblunder's PokerDex entry once a player owns all three Charblunder cards.
- New table: `migrations/0003_inbox.sql`. Apply it to the live database before deploying this version.

### Changed
- **Clear progress after an upload.** "Make study material" now opens a progress screen over the page. It says "Please wait — you don't need to do anything", lists the three steps (read the pages, write the questions, check them) with ✓ as each finishes, shows a progress bar and an estimate of time left (from this run's own speed), and offers Stop. When it's done the same screen says "Ready to study!" with **Start studying**, or "Stay on this page".
- **Typed answers are a word or two.** Claude's instructions (`claude-writer-3`) keep short-answer and fill-in answers to one word, a name or a number (at most three words), with other spellings in "accepted". Any longer typed answer becomes a flashcard you mark yourself, also for questions rewritten after a report.
- Answers of 2–4 words accept the key words in any order, each with a small typo allowed ("Moridin and Ishamael" for "Ishamael and Moridin").
- **Short-answer questions are optional.** Quiz and Adaptive review leave out questions where you type a short answer; a checkbox on the Study page ("Also ask the N short-answer questions") adds them back. Flashcards and Multiple choice still use them (nothing is typed there), and "retry missed" keeps exactly the questions you missed.
- **Flashcards: rating is the last step.** After "I knew it", "Unsure" or "Missed it" the next card comes up straight away; the extra "Next" button is gone. Points still count (shown in the sidebar total).
- The on-device generator says "What is osmosis?" rather than "What are osmosis?".
- **Nothing of a card shows until it's yours** (from a purchase, a pack or a prize).
  - Shop, "Pick a specific card": cards you don't have are face down with only the character's name. No rarity, kind or text, also in the purchase confirmation.
  - Binder: cards you don't have show only the name on a plain silhouette (the same shape for every card) and can't be opened. Rarity, format and species filters and the rarity sort only look at cards you own, so they can't hint at a missing card. The "Silhouettes for missing" checkbox and the renderer-test-gallery link are gone.
- **PokerDex entries unlock as you collect.** Until you have any card of a creature, its entry shows only its name and type icon. One card unlocks its facts, lore and cards; cards you don't have stay hidden silhouettes. The concept art and reference sheets appear only once you have all of its cards (it shows "You have 2 of 3").

### Docs
- Full-art (illustration rare) text-safe zones, measured on the live card layout, added to `docs/spec/CARD_DESIGN_STANDARD.md` and `docs/ART_WORKFLOW.md`, and logged for the art pipeline in the production log. The subject belongs in the 17–60% band; the top 16% and bottom 38% hold card text. New full-art illustrations only; existing ones unchanged for now.
- 6 tests (156 total).

## 0.8.0 — 2026-12-05

### Removed
- **Sample quizzes.** New games no longer start with the two demo subjects ("Demo: Biology", "Demo: History"). Existing games have them cleared automatically on the next load, including the online save, and on every device that syncs. Only the player's own material remains.
  - A sample subject that holds one of the player's own units is kept, renamed without "Demo:".
  - Points already earned are kept.
  - The Settings button "Remove demo study samples" and the admin "Sample quizzes" tab are gone.
  - The sample file stays in the repo only as a test fixture.
- 1 test (151 total).

## 0.7.2 — 2026-12-05

### Added
- **Start over** on a guide's "Make study material" panel: archives every question made automatically from that guide (drafts, ready and reported ones) that you never edited, then makes a fresh set. Questions you edited or wrote stay, and so does practice history.
- Review drafts says who wrote each question ("Claude" or "on-device, not AI"), marks ones you reported, and has "Discard all on-device drafts".

### Changed
- **Claude writes stand-alone questions** (prompt version `claude-writer-2`): never about the guide's own layout ("answer 11", "the list above", "the passage"). A guide's review questions are rewritten as normal questions with their answers, or skipped if the guide doesn't answer them.
- A new Claude run (like the new prompt version) replaces earlier Claude questions from the same guide that were never edited, as well as on-device ones. An on-device run never replaces Claude questions.
- "Flag question" during study is now **Report question**. You pick what's wrong (doesn't make sense, wrong answer, bad choices, too obvious, not worth studying), the question leaves practice right away and the session moves on. Then it goes back to whatever made it:
  - **Claude's questions** go back to Claude with their page and your reason (`POST /api/ai/fix-question`). Claude writes one better question on the same idea, which replaces it once it passes the checks, or drops it if the idea isn't worth studying. A message says which.
  - **On-device (not AI) questions** are removed.
  - Questions you wrote or edited, or any question when Claude isn't available, wait in Review drafts.
- 4 tests (150 total).

## 0.7.1 — 2026-12-05

### Added
- **Multiple choice** as a study activity (next to Flashcards, Quiz and Adaptive review). It uses questions written as multiple choice, and turns flashcards, short-answer and fill-in-the-blank questions with short answers into four choices. The wrong choices are answers from other questions in the same unit (or, if the unit is small, the same subject), so they all come from your own material. The same question always shows the same choices.
- **Forgiving spelling** in typed answers (fill-in-the-blank and short answer). Small typing mistakes count as correct, with "Close enough! It's spelled …". Short words (4 letters or fewer) must be exact. Answers with numbers are never fuzzy. A response that is (or is closer to) another answer from the same subject, like "meiosis" for "mitosis", is not treated as a typo. The first letter must match.
- When new questions are made for a source, earlier on-device (not AI) questions from it that were never edited are archived, so a Claude run replaces them instead of mixing with them. Edited questions and practice history are kept.
- 8 tests (`tests/choices.test.ts`, 2 in `tests/autobuild.test.ts`; 146 total).

### Fixed
- The on-device generator (not AI) no longer turns a study guide's own review prompts and instructions ("Name the two halves of…", "Why did…?", "Explain how…") into fill-in-the-blank questions. It reads guides line by line (bullets, numbered items, lines wrapped mid-sentence) and turns "Term: meaning" / "Term – meaning" lines into flashcards. Version `mock-gen-2`.

## 0.7.0 — 2026-12-05

### Added
- **One-step study material.** "Save and make study material" on Scan / Import now goes straight from upload to questions you can study: it reads page photos that have no text yet, writes questions from every readable page, and puts the questions that pass the automatic checks into play. It ends on "Ready to study: N questions" with a Study now button. No approval pages.
- **Claude question writer** (real AI, `claude-opus-5-5`) on the PokerMans server (`POST /api/ai/make-questions`). It writes flashcards, multiple choice, true/false, fill-in-the-blank and short-answer questions covering the whole guide, each citing a quote from its page. Only the unit name and the page text are sent (photos only when they still need reading). It asks for consent first, and spending counts toward the owner's monthly Claude budget. Batches of up to 4 pages per request.
- A "Make study material" panel on every source page, so guides uploaded earlier can be processed with one button. It also lets you choose Claude or the on-device generator (not AI, labelled as such), and has an optional "Let me look over the questions before they count".
- If reading a photo with Claude fails (budget used up, daily limit), the remaining photos are read on this device instead.
- 7 tests (`tests/autobuild.test.ts`, using a fake Claude; 138 total).

### Changed
- Questions that fail a check (answer not among the choices, quote not found on its page, ...) are kept aside under "need a quick look (optional)" instead of blocking anything.
- Quote checks ignore curly quotes, dashes, spacing and end punctuation.
- The step-by-step tools (read single pages, the on-device generator with manual review) moved under "More tools" on the source page.
- Each player can use Claude up to 60 times a day (a page read, or a batch of up to 4 pages turned into questions), up from 40 page reads.

## 0.6.1 — 2026-12-05

### Changed
- **Unit tests roll into exams:** a unit joins midterm and final study the day after its own test date (undated units are always included). Until then it's studied for its own test. "Include them anyway" adds untested units for one session.
- The Study page's midterm/final choice lists which units are included and which are still waiting for their test.
- The Library's exam table marks unit tests that are done.

### Added
- **Past unit tests** on the Study page (under "Coming up"), most recent first, each with "Study for it" and "Change date". If a test is moved to a later date, it moves back to "Coming up" and out of exam study until then.
- Labels don't repeat "test" when a unit is already named "… test", "… exam" or "… quiz".
- 3 tests (131 total).

## 0.6.0 — 2026-12-05

### Added
- **Midterm and final dates** per subject (Library → a subject's "Exams" panel), next to each unit's existing test date.
- **Exam study sets:** the final covers every unit of the subject; the midterm covers units tested on or before the midterm date, plus units with no test date. Either can be changed unit by unit with a checkbox.
- **Study → "Midterm or final"** builds a session from that exam's units. "Study for the midterm/final" buttons in the Library.
- **Coming up** on Study and Headquarters: upcoming tests, midterms and finals, soonest first, each with "Study for it" (opens adaptive review). Dates only: no countdowns.
- **Everything (all subjects, mixed):** subjects take turns, so a round mixes every subject. Adaptive review keeps its priority order and mixes subjects within it.
- Each question in a session now shows its subject and unit.
- 8 tests (`tests/exams.test.ts`; 129 total).

## 0.5.0 — 2026-12-05

### Changed
- **Real prize cards.** Owner rule: a card becomes a real prize ("released") as soon as its card illustration is approved in the manifest. The first six are Chickapu's (FM-001, FM-022, FM-043) and Charblunder's (FM-002, FM-023, FM-044). Other cards stay planned until their art arrives. This happens when the catalog loads (`releaseFinishedCards`); the supplied catalog files are unchanged.
- Demo mode is now off by default, so packs, direct buys and admin gifts give real cards. Players whose settings predate this get a one-time switch (`realPrizesSince`); anyone who turns demo mode back on keeps it. Demo cards collected earlier stay in the separate demo inventory.
- Shop and Settings text explain which cards are real and how many are finished.
- Tests updated for the rule, plus new tests for the release and the one-time switch (121 total).

## 0.4.4 — 2026-12-05

### Added
- Card faces use delivered art for type icons (`UI-TYPE-*`), rarity icons (`UI-RARITY-*`, label kept for screen readers) and the holo texture (`FX-HOLO-RAINBOW`, blended over the art only). Until each is approved, the drawn glyph, text symbol or CSS gradient shows.
- Type icons installed: fire, water, electric, grass (cards, attack costs, weakness, PokerDex). Rarity icons: common, rare, ultra rare. Holo texture `FX-HOLO-RAINBOW` (shipped as a 512 px JPEG).
- 20 manifest slots for type, rarity and holo art (182 asset rows in total).
- Charblunder card art for all three of his cards (FM-002, FM-023, FM-044).
- Chickapu card art for all three of his cards: standard (FM-001), holo (FM-022) and illustration-rare full art (FM-043). Host portraits for Ash Ketchup and Professor Oatmeal (shipped at 384 px on a warm backdrop).

## 0.4.3 — 2026-12-05

### Added
- Collection Archive background on the Binder and gallery.
- Illustrated nav icons for every nav item: Scan / Import, Library / Lab, Binder, PokerDex, Progress, Challenges and Settings join Headquarters, Study and Packs & Shop. The same icons now replace the text symbols on the Headquarters shortcut buttons.
- Quiz icon on the Study setup's Quiz choice.
- 9 manifest rows in `ASSET_MANIFEST.supplement.csv` (162 asset rows in total).

### Changed
- Packs & Shop icon re-delivered (revision 2): the gap inside the bag handle is now transparent.

## 0.4.2 — 2026-12-05

### Added
- Card Emporium background on Packs & Shop, and the Pack Opening stage (with a lighter wash) behind pack reveals.
- Research Points coin beside point amounts (sidebar, phone top bar, shop, study rewards).
- Illustrated nav icons for Headquarters, Study and Packs & Shop (sidebar, phone tab bar, More menu).
- 6 manifest rows in `ASSET_MANIFEST.supplement.csv` (153 asset rows in total).

## 0.4.1 — 2026-12-05

### Added
- Approved art from the art session: the PokerMans logo (header), the universal card back, the QuestionaBall icon, and three environment backgrounds (Trainer HQ, Research Lab, Training Grounds).
- Screens now sit in an environment by area, under a light wash so text stays readable. Hidden in high-contrast mode, and on study screens with Plain study on.
- The QuestionaBall appears in study sessions and is the browser tab and iPhone home-screen icon.

### Changed
- Backgrounds and the card back are served as JPEG (the PNG masters were 2.8–3.4 MB each). Manifest rows for the backgrounds are in `ASSET_MANIFEST.supplement.csv` (147 asset rows in total).

## 0.4.0 — 2026-12-04

### Added
- iPhone HEIC/HEIF photos can be imported (and used for Retake). They are converted to JPEG on the device: natively in Safari, with a bundled decoder elsewhere.
- **Read text from photos** on each source: read one page or all pages that need text.
  - On this device (free): Tesseract with the English model, served by the site itself; the photo never leaves the device.
  - Claude AI (`claude-opus-5-5`, low effort, with Anthropic's server-side fallback on refusals): sends only the page photo through the PokerMans server, after the player agrees. Needs the owner's `ANTHROPIC_API_KEY` secret.
  - Text read either way is marked with its origin and confidence and stays editable.
- Admin **AI reading** tab: status, this month's estimated spend and pages, and the monthly limit (default $5; 0 switches Claude reading off). Each player can read up to 40 pages a day with Claude.
- D1 migration `0002_ai_reader.sql` (settings and an AI usage log with token counts and cost only).
- 7 tests for the Claude reader against a fake Anthropic API (119 total).

### Changed
- Privacy, import and settings text now explain when a photo is sent to Claude.

## 0.3.0 — 2026-12-04

### Added
- Player sign-in with first name + PIN, and online saves that follow the player to any device (Cloudflare Worker + D1). Offline play still works and uploads later; edits from two devices are merged.
- Admin page (`#/admin`, password): players and progress, add/remove, reset PIN, rename, give RP or packs, browse all cards, creatures and sample quizzes.
- Account box with save status and sign-out (sign-out removes the game from that device).
- Live at https://flashcards.pondsworth.com.
- 16 server tests (112 total).

### Changed
- Privacy, backup, import and delete wording now says where data is kept. Signed in, "Delete all my data" also deletes the online copy.
- GitHub Pages publishing removed; the workflow now only runs tests and a build.

## 0.2.0 — 2026-12-04

### Added
- Artwork pipeline:
  - Art Studio page (`#/art`): drop images, see them on real cards / back / pack / portraits, install on the dev server
  - `npm run art` (status / ingest / add / hide)
  - checks on format, size and shape; unsafe SVGs are refused
  - previous versions archived
  - manifest rows edited in place, one line at a time
  - revision-based cache busting
- Host portrait slots (`ASSET_MANIFEST.supplement.csv`, 8 rows). The supplied manifest is unchanged.
- Approved art now appears for portraits, pack fronts (six decorative variants), PokerDex master / expression / power sheets, and the logo.
- GitHub Pages workflow (inactive until a repository exists).
- 27 new tests (96 total).

### Fixed
- Editing the manifest while the dev server runs now reloads the page fully instead of hot-patching (which crashed the app shell).

## 0.1.0 — 2026-12-04

First build: Milestones 0, 1A and 1B (mock).

### Added
- Project setup: React 18, Vite, TypeScript, IndexedDB (`idb`), Vitest. DB schema v1. Backup format v1 with a v0→v1 migration.
- Catalog loader:
  - validates and merges the supplied First Mistakes set and creature catalog, IDs unchanged
  - registries with safe fallbacks for unknown types, rarities, formats, kinds and statuses
  - auto-discovers expansion bundles
  - the synthetic expansion fixture (SX set, PM-C0022) loads in tests with no code changes
- Card renderer:
  - standard, full-art, trainer and item formats
  - foil overlay, rarity marks
  - long-text density scaling
  - labelled placeholder art until the manifest marks art approved
  - card gallery with edge cases
- Study:
  - library and question editor with revisions, CSV/JSON import
  - flashcards, quiz modes, adaptive review
  - resumable sessions, grade override, flags
- Scheduler (1/3/7/14/30 days, 20h for misses) and concept mastery.
- Economy:
  - idempotent RP ledger with per-cycle reward keys
  - session bonus
  - pack shop with committed draws and rarity fallback
  - persistent pack reveal
  - direct purchase, duplicate exchange
- Demo mode: separate DEMO inventory, sample study set, removable.
- Binder, PokerDex, progress page, challenges placeholder page.
- Ash Ketchup and the human cast as hosts, with dialogue pools in JSON and labelled portrait placeholders. Chickapu reaction lines.
- Settings: accessibility options, sound toggle, backup/restore (merge/replace, dry-run validation), delete-all.
- Content page: bundle import with diff preview, art status report.
- Import (1B):
  - PDF/photo/text sources with checksum de-duplication
  - on-device PDF text
  - page viewer and rotation
  - consent gate
  - idempotent, resumable, cancellable ingestion jobs
  - AI provider interface plus a **mock** provider (labelled "not AI")
  - draft validation including the evidence-excerpt check
  - review and approval screen
  - mock keyword tutor

### Fixed during the build
- A cancel request could be overwritten by the job's own progress save.
- Re-running generation could duplicate drafts. Draft IDs are now stable per source page.
- Answering a question skipped its feedback screen.
- Reopened packs replayed the flip animation.
- On mobile, the page heading was hidden under the top bar after navigation.
- Mock generator: no longer treats long clauses as terms. A pattern-matcher can still produce odd questions.
