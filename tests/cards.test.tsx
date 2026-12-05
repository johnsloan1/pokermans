import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { CardFront } from '../src/components/cards/CardFront';
import { CardBack } from '../src/components/cards/CardBack';
import { buildCatalog, mergeBundle } from '../src/domain/catalog/loader';
import { baseBundle } from '../src/domain/catalog/shipped';
import { EDGE_CASES } from '../src/features/collection/CardGallery';
import expansion from './fixtures/expansion-synthetic.json';
import type { CatalogBundle } from '../src/domain/catalog/types';

const catalog = mergeBundle(buildCatalog([baseBundle()]).catalog, expansion as CatalogBundle);
const html = (id: string) => renderToStaticMarkup(<CardFront card={catalog.cards.get(id)!} catalog={catalog} />);

describe('card renderer', () => {
  it('renders standard, holo and full-art formats from the card snapshot', () => {
    const std = html('FM-001');
    expect(std).toContain('Chickapu');
    expect(std).toContain('Butt Bolt');
    expect(std).toContain('Also takes 30 damage, every time.');
    expect(std).toContain('layout-standard');
    expect(std).not.toContain('class="foil"');
    expect(html('FM-022')).toContain('is-foil');
    expect(html('FM-043')).toContain('layout-full');
  });
  it('unapproved art shows a labelled placeholder, never an image', () => {
    const c = structuredClone(catalog);
    c.assets.set('FM-001-ART', { ...c.assets.get('FM-001-ART')!, status: 'planned' });
    const out = renderToStaticMarkup(<CardFront card={c.cards.get('FM-001')!} catalog={c} />);
    expect(out).toContain('Art pending');
    expect(out).not.toMatch(/<img[^>]+cards\/FM/);
  });
  it('approved art resolves through the manifest path', () => {
    const c = structuredClone(catalog);
    c.assets.set('FM-001-ART', { ...c.assets.get('FM-001-ART')!, status: 'approved' });
    const out = renderToStaticMarkup(<CardFront card={c.cards.get('FM-001')!} catalog={c} />);
    expect(out).toMatch(/<img[^>]+src="[^"]*art\/assets\/cards\/FM\/FM-001\.webp(\?[^"]*)?"/);
  });
  it('handles edge cases: long text, unknown type/rarity/format, trainer and environment kinds, missing asset', () => {
    for (const card of EDGE_CASES) {
      const out = renderToStaticMarkup(<CardFront card={card} catalog={catalog} />);
      expect(out).toContain(card.name.slice(0, 20));
    }
    const long = renderToStaticMarkup(<CardFront card={EDGE_CASES[0]} catalog={catalog} />);
    expect(long).toMatch(/dense-[23]/);
    const unknown = renderToStaticMarkup(<CardFront card={EDGE_CASES[1]} catalog={catalog} />);
    expect(unknown).toContain('Plasma (unknown type)');
    expect(unknown).toContain('Mythic Plus (unlisted rarity)');
    expect(html('SX-003')).toContain('Peer Review');
  });
  it('the card back is identical for every card', () => {
    expect(renderToStaticMarkup(<CardBack catalog={catalog} />)).toBe(renderToStaticMarkup(<CardBack catalog={catalog} />));
    expect(renderToStaticMarkup(<CardBack catalog={catalog} />)).toContain('/art/assets/shared/card_back.jpg'); // the approved, installed back
  });
});
