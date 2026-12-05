# Art workflow

Every slot shows a **labelled placeholder** until real art is installed and approved. There are 143 slots:
- 63 card art
- 21 creature master sheets, 21 expression sheets and 21 power-sequence sheets
- 6 pack fronts
- 8 host portraits
- the card back, logo and QuestionaBall icon

Installing art never needs code changes.

## The easy way (owner)

1. Save finished images into the **Art Inbox** folder next to the PokerMans package in Dropbox. Its `HOW TO USE.txt` lists the file names and shapes.
2. Ask Claude to "install the art in the Art Inbox". Claude runs the command below, reports what went in, and lists anything that needs a rename or a re-export.

## Three ways to install

| Way | Who | What happens |
|---|---|---|
| **Art Studio** page (Settings → Catalog content → Open Art Studio, or `#/art`) | anyone running `npm run dev` on this computer | Drop images in. Each is matched to a slot and shown **on the real card / back / pack / portrait** at once (labelled PREVIEW, this tab only). "Install" writes it into the project. On the public website or a phone, preview works but install is unavailable. |
| `npm run art -- ingest <folder>` then `--apply --move` | Claude / developer | Previews matches for every image in a folder; `--apply` installs clear matches; `--move` files them into `<folder>/Installed/`. Unclear names and wrong shapes are left in place with a reason. |
| `npm run art -- add <file> <ASSET_ID>` | Claude / developer | Installs one file into a named slot (for files whose name says nothing, like "ChatGPT Image Dec 4.png"). |

Other commands:
- `npm run art -- status`: approved / total per role.
- `npm run art -- hide <ASSET_ID>`: puts the placeholder back. The file is kept.
- `--status review`: installs a file but keeps the placeholder until it is approved.

## What "install" does

The same code runs for all three ways (`scripts/artInstall.ts`):

1. **Identifies the image by its bytes** (PNG, JPEG, WebP, GIF, SVG), not by its extension, and reads its pixel size.
2. **Checks the fit** against the manifest row:
   - A shape more than 15% off the slot's aspect is refused (it would be badly cropped). The message names the size to re-export at.
   - A shape slightly off, low resolution, over 12 MB, or a derivative installed before its creature's master is approved gives a warning only.
   - SVGs containing scripts, event handlers, external links or `foreignObject` are refused.
3. **Copies** the file to `public/art/<manifest path>`. The extension is changed to the real type, e.g. `FM-001.webp` → `FM-001.png`.
4. **Archives** any previous file into `art-archive/` (not shipped, not committed).
5. **Updates only that manifest row**: `path`, `status` → `approved`, `revision` + 1. Every other line of the CSV is left byte-for-byte unchanged, which is tested.
6. The game loads art as `art/<path>?r=<revision>`, so a replaced image is never served stale from cache.

## Filename matching

Matching never guesses between candidates. Recognised names:

| File name | Slot |
|---|---|
| `FM-001.png`, `fm_001 final.webp` | card art for FM-001 |
| `PM-C0003-MASTER.png`, `PM-C0003 master v2.png`, `Squirtleak master.png` | creature master sheet |
| `Chickapu expressions.png`, `Chickapu power.png` | expression / power-sequence sheets |
| `FM-PACK-009.png` | pack front |
| `Ash Ketchup portrait.png`, `HUMAN-OATS-PORTRAIT.png` | host portrait |
| `card back.png`, `PokerMans logo.svg` | shared assets |

`Chickapu.png` alone is ambiguous (which sheet?). `ChatGPT Image….png` matches nothing.

## Where art appears

| Role | Shown in | Shape |
|---|---|---|
| `card_art` | every card face (binder, packs, shop, gallery, PokerDex) | 5:3, or 63:88 for full-art cards: keep the subject in the 17–60% band, see “Full-art text-safe zones” in `spec/CARD_DESIGN_STANDARD.md` |
| `card_back` (`SHARED-BACK`) | every unrevealed card | 63:88 |
| `pack_art` | shop and pack opening. Each opened pack shows one of the six fronts (`wrapperAssetIds` in `src/content/config/packs.v1.json`); the front is decorative and never affects contents | 2:3 |
| `master` | PokerDex creature page | 3:2 |
| `expressions`, `power_sequence` | PokerDex creature page, only once installed | 3:2 |
| `portrait` | host speech panels | 1:1 |
| `logo` (`SHARED-LOGO`) | app header (replaces the text wordmark) | flexible |
| `icon` (`SHARED-QUESTIONABALL`) | beside the question counter in study sessions; the browser tab icon and iPhone home-screen icon are made from it (`public/icons/`, regenerate by hand if the ball changes) | 1:1 |
| `ui_icon` (`UI-ICON-*`) | `UI-ICON-RESEARCH-POINTS`: coin beside point amounts (sidebar, top bar, shop, study rewards). `UI-ICON-NAV-*`: one icon per nav item (sidebar, phone tab bar, More menu), also on the Headquarters shortcut buttons. `UI-ICON-NAV-QUIZ`: on the Study setup's Quiz choice. A missing icon falls back to the item's text symbol. Shipped at 128 px | 1:1 |
| `type_icon` (`UI-TYPE-*`), `rarity_icon` (`UI-RARITY-*`), `holo_texture` (`FX-HOLO-RAINBOW`) | card face parts: type icon in header, attack costs, weakness, PokerDex; rarity icon in the footer; holo texture over the art of holo and illustration-rare cards. Icons shipped at 128 px. IDs with an underscore (e.g. `UI-RARITY-ULTRA_RARE`) install with `npm run art -- add` | 1:1 |
| `environment` (`ENV-*`) | full-window background behind the page, under a cream wash: Trainer HQ on Headquarters; Research Lab on library, import, sources, PokerDex; Training Grounds on study, sessions, results, progress, challenges; Card Emporium on Packs & Shop; Pack Opening stage (lighter wash) on pack reveal; Collection Archive on Binder and gallery. Hidden in high-contrast mode and, with Plain study on, on study screens | 16:9 |

Cards keep live text, stats and frames: art is never baked with text (CARD_DESIGN_STANDARD). Foil is a CSS overlay.

## Notes

- **Opaque art ships as JPEG.** Backgrounds and the card back are delivered as multi-megabyte PNGs; they are converted to high-quality JPEG (about 0.6–0.75 MB) before installing so pages load fast on phones. The installer follows the real format and updates the manifest path. The original PNGs stay in the Dropbox `Installed` folder. Art with transparency (logo, QuestionaBall, sprites) stays PNG.
- **Environment backgrounds** (`ENV-*`) and **UI icons** (`UI-ICON-*`) are not in the supplied manifest either; they are in the supplement file.
- **UI icons ship at 128 px** (delivered at 512 px; shown at about 1.2–1.6em), so the installer's "only 128×128" warning is expected for them.
- **Host portraits** are not in the supplied manifest. The build added them in `src/content/catalog/ASSET_MANIFEST.supplement.csv` (same columns), so the supplied file keeps its 136 rows and IDs.
- `PM-C0001-CONCEPT` / `docs/reference/chickapu_canonical_concept.png` is **reference only**. The pipeline refuses to install it as game art.
- For a new expansion, put asset rows in the bundle's `assets` array (same column names as the CSV).
- Everything in `public/` ships with the website. Keep originals and source files elsewhere, e.g. the Dropbox `Installed` folder.
