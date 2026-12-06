import { describe, expect, it } from 'vitest';
import { foilTextureId } from '../src/components/cards/parts';
import { buildCatalog } from '../src/domain/catalog/loader';
import { baseBundle } from '../src/domain/catalog/shipped';
import { isArtApproved } from '../src/domain/catalog/registries';

describe('holo textures', () => {
  it('picks sparkle for legendary, cosmic for full art, rainbow otherwise', () => {
    expect(foilTextureId({ rarity: 'legendary' }, false)).toBe('FX-HOLO-SPARKLE');
    expect(foilTextureId({ rarity: 'legendary' }, true)).toBe('FX-HOLO-SPARKLE');
    expect(foilTextureId({ rarity: 'ultra_rare' }, true)).toBe('FX-HOLO-COSMIC');
    expect(foilTextureId({ rarity: 'rare' }, false)).toBe('FX-HOLO-RAINBOW');
  });
  it('ships all three textures and every type and rarity icon as approved', () => {
    const { catalog } = buildCatalog([baseBundle()]);
    const ids = ['FX-HOLO-RAINBOW', 'FX-HOLO-COSMIC', 'FX-HOLO-SPARKLE',
      ...['fire','water','electric','grass','psychic','fighting','rock','ice','ghost','normal','dragon','neutral'].map((t) => `UI-TYPE-${t.toUpperCase()}`),
      ...['common','uncommon','rare','ultra_rare','legendary','error'].map((r) => `UI-RARITY-${r.toUpperCase()}`)];
    for (const id of ids) expect([id, isArtApproved(catalog.assets.get(id)?.status ?? 'planned')]).toEqual([id, true]);
  });
});
