# Card design standard v0.1

## Shared renderer contract
Portrait 63:88; reference canvas 1260×1760. Use consistent rounded corners (proposed radius 55px), outer safe inset 50px and a 12-column internal grid. All positions scale proportionally. Original PokerMans type icons and logo; familiar classic trading-card conventions with an original visual identity. No copied official card scans, fonts or logos. Accessibility: readable text at inspection size, alt descriptions, contrast under overlays, rarity indicated by text/symbol as well as color. Text is live HTML/CSS or equivalent, not baked into generated creature illustrations.

## Standard / holographic card
Golden-yellow outer border (proposed #D7AB38) and elemental tinted inner panel. At 1260×1760, proposed bounds: x=60–1200; header y=60–205; framed art x=90–1170, y=220–868 (5:3); species strip y=880–940; attacks y=960–1370; weakness/resistance/retreat y=1390–1485; flavor y=1500–1630; collector/set/rarity footer y=1640–1705. Adapt vertical space for long move descriptions without clipping; inspect on narrow phones. Header includes classification, name, HP and element icon. Attack row has energy icons, move label, damage and effect. Footer contains set code, printed card number and rarity. Do not add an oversized logo on front. Holo uses same layout with art-only foil and separate CSS sheen, optional border highlights. Reduced-motion mode uses static sheen.

## Illustration rare / future premium
Full portrait artwork, subtle frame, original header at top, high-contrast text panel near bottom (translucent solid or gradient). Keep main face/action within middle 55–65% of artwork and away from top 14% / bottom 27%. Retain essential statistics and collector details. Future premium formats may change embellishments, not outer proportions. Rarity independent of format, based on catalog metadata. Do not bake foil or text into base art; use original overlay styles.

## Asset specs
- Standard/holo: landscape 5:3, target 1800×1080 or larger; crop to ratio if necessary without clipping key features. Full illustrated background. PNG or high-quality WebP.
- Full art: portrait 63:88 (1260×1760 or higher); no text.
- Character references: landscape, high resolution, equal-scale views, neutral background; separate expressions and power sheet preferred. Text-free art; labels can be added after.
- Sprite: transparent PNG, square target 1024×1024, consistent ground baseline; green fallback #00FF00 only if needed.
- Card back: portrait 63:88, exact same asset for all cards. Royal blue/indigo energy vortex, original PokerMans wordmark in opposite orientations, central purple/cream QuestionaBall with question mark, original stars, approximate rotational symmetry. No hints to rarity. Logo can be a separately rendered SVG. 
- Pack front: portrait ~2:3, crimped foil silhouette, original logo and creature; render pack size/set labels separately. All pack art decorative; contents independent.

## Element design tokens (proposed)
Electric #F3CF55 lightning; Fire #E77D4B flame; Water #74B6E3 droplet; Grass #89BC76 leaf; Psychic #B49AD8 spiral eye; Fighting #CF8C60 fist; Rock #B8A185 angular rock; Ghost #8E79B9 spectral flame; Normal #E4DCC8 star; Ice #A8DDE6 snowflake; Dragon #D1B76B dragon; Air #A7D5EA feather. Original vector glyphs and consistent line weight. Neutral energy token for generic requirements. Colors are starting points subject to contrast and design review.

## Rarity labels
common = Painfully Common (●); uncommon = Mildly Uncommon (◆); rare = Surprisingly Rare (★); ultra_rare = Unnecessarily Rare (★★); legendary = Questionably Legendary (★★★); error = Manufacturing Mistake (?). A card may be rare regardless of its format. Suggested initial standard common, holo rare, illustration rare ultra_rare; future distributions can differ without changing renderer.

## Full-art (illustration rare) text-safe zones

The card text is drawn over full-art illustrations, so the art must leave room for it. Measured on the live card layout (portrait 63:88; reference canvas 1260×1760):

| Band | Height (% from top) | On 1260×1760 | What the card draws there | What the art should put there |
|---|---|---|---|---|
| Header | 0–16% | y 0–282 | name, class, HP, type icon | background only (sky, wall, light, pattern). No face, eyes, hands or key action. |
| Subject zone | 17–60% | y 300–1056 | nothing | the character: face, eyes, expression, hands, the funny or interesting part of the pose. Keep it inside x 100–1160 (8–92% width). |
| Text band | 62–100% | y 1091–1760 | species line, attacks and effects, weakness/resistance/retreat, flavour text, footer | low-detail continuation (ground, body below the waist, cloak, smoke, pattern) that still reads under a dark translucent panel. Nothing important. |

Cards with a lot of text push the text panel up to about 64% from the top; 62% leaves a margin. A full-bleed composition is still welcome (the overlay look stays): just frame the subject higher and smaller than in a standard card illustration. Existing full-art cards stay as they are for now; this applies to new and redone full-art illustrations.
