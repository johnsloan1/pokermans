import { useState } from 'react';
import { useApp } from '../../app/store';
import type { CardDefinition } from '../../domain/catalog/types';
import { CardFront } from '../../components/cards/CardFront';
import { CardBack, CARD_BACK_ASSET_ID } from '../../components/cards/CardBack';
import { isArtApproved } from '../../domain/catalog/registries';
import { CardInspect } from '../../components/cards/CardInspect';
import { Back } from '../../components/ui';

/** Renderer edge cases (synthetic, never collectible) used for visual checks at phone and desktop sizes. */
export const EDGE_CASES: CardDefinition[] = [
  { cardId: 'TEST-001', setId: 'TEST', collectorNumber: 1, kind: 'creature', creatureId: null, format: 'standard', rarity: 'common', classification: 'Basic', name: 'Professor Oatmeal’s Absolutely Unreasonably Long Creature Name', typeId: 'grass', species: 'Overlong Label Specimen', stats: { hp: 340, weakness: { type: 'fire', multiplier: 2 }, resistance: { type: 'water', value: -30 }, retreatCost: 4 }, moves: [{ name: 'Extended Abstract', damage: 20, energy: ['grass', 'neutral', 'neutral'], effect: 'Flip a coin until you get tails. For each heads, read one more paragraph of the methodology section aloud. This attack does nothing extra, but it does take a very long time and everyone involved regrets it.' }, { name: 'Peer Review', damage: '30+', energy: ['grass', 'grass', 'psychic', 'neutral'], effect: 'If the opponent has already cited this card, this attack does 90 more damage and an apology.' }], flavor: 'The label maker ran out of tape halfway through, then kept going on sheer willpower and a second label maker.', artAssetId: 'DOES-NOT-EXIST', availability: 'planned' },
  { cardId: 'TEST-002', setId: 'TEST', collectorNumber: 2, kind: 'creature', creatureId: null, format: 'holo', rarity: 'mythic_plus', name: 'Plasmoo', typeId: 'plasma', species: 'Unknown-Type Cow', stats: { hp: 70 }, moves: [{ name: 'Mystery Moo', damage: 40, energy: ['plasma'] }], flavor: 'Type and rarity are not in the registry.', availability: 'planned' },
  { cardId: 'TEST-003', setId: 'TEST', collectorNumber: 3, kind: 'trainer', creatureId: null, format: 'standard', rarity: 'uncommon', name: 'Major Mayo', typeId: null, moves: [{ name: 'Formal Inspection', effect: 'Look at the top three cards of your deck. Comment on their posture.' }], availability: 'planned' },
  { cardId: 'TEST-004', setId: 'TEST', collectorNumber: 4, kind: 'environment', format: 'gold_foil', rarity: 'error', name: 'Misprinted Meadow', moves: [], availability: 'planned' },
];

export function CardGallery() {
  const { catalog } = useApp();
  const [open, setOpen] = useState<CardDefinition | null>(null);
  const [width, setWidth] = useState(220);
  const samples = ['FM-001', 'FM-022', 'FM-043', 'FM-002', 'FM-020', 'FM-021'].map((id) => catalog.cards.get(id)).filter(Boolean) as CardDefinition[];
  return (
    <div>
      <Back to="binder" label="Binder" />
      <h1>Card renderer gallery</h1>
      <p className="muted">Live-rendered samples: standard, holo and illustration-rare formats, several types, plus synthetic edge cases (long text, unknown type/rarity/format, trainer and environment kinds, missing art). Art shows labelled placeholders until approved assets are added to the manifest.</p>
      <label htmlFor="gw">Card width: {width}px</label>
      <input id="gw" type="range" min={120} max={420} value={width} onChange={(e) => setWidth(Number(e.target.value))} style={{ width: '100%', maxWidth: 400 }} />
      <h2>Catalog samples</h2>
      <ul className="row gap-lg" style={{ listStyle: 'none', padding: 0, alignItems: 'flex-start' }}>
        {samples.map((c) => <li key={c.cardId} style={{ width }}><button className="card-button" onClick={() => setOpen(c)} aria-label={`Inspect ${c.name}`}><CardFront card={c} catalog={catalog} /></button><p className="small">{c.cardId} · {c.format}</p></li>)}
        <li style={{ width }}><CardBack catalog={catalog} /><p className="small">Universal back{isArtApproved(catalog.assets.get(CARD_BACK_ASSET_ID)?.status ?? "") ? "" : " (placeholder)"}</p></li>
      </ul>
      <h2>Edge cases (synthetic)</h2>
      <ul className="row gap-lg" style={{ listStyle: 'none', padding: 0, alignItems: 'flex-start' }}>
        {EDGE_CASES.map((c) => <li key={c.cardId} style={{ width }}><button className="card-button" onClick={() => setOpen(c)} aria-label={`Inspect ${c.name}`}><CardFront card={c} catalog={catalog} /></button><p className="small">{c.cardId}</p></li>)}
      </ul>
      {open && <CardInspect card={open} catalog={catalog} onClose={() => setOpen(null)} />}
    </div>
  );
}
