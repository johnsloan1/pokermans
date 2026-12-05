import { AssetImage, useAssetSrc } from '../../components/art';
import { useState } from 'react';
import { useApp, useData } from '../../app/store';
import { href } from '../../app/router';
import { loadOwnership } from '../../adapters/storage/queries';
import { cardsForCreature } from '../../domain/catalog/loader';
import { typeInfo } from '../../domain/catalog/registries';
import type { CardDefinition, Catalog } from '../../domain/catalog/types';
import { TypeIcon } from '../../components/cards/TypeIcon';
import { PlaceholderArt } from '../../components/cards/parts';
import { CardGrid } from '../../components/cards/CardGrid';
import { CardInspect } from '../../components/cards/CardInspect';
import { HostLine } from '../../components/Host';
import { Back } from '../../components/ui';

/** Lore is never locked by ownership. `inspirationInternal` is internal and not shown. */
export function PokerDex({ creatureId }: { creatureId?: string }) {
  const { catalog, mode, settings } = useApp();
  const owned = useData((d) => loadOwnership(d, mode), [mode]);
  const [open, setOpen] = useState<CardDefinition | null>(null);
  const creatures = [...catalog.creatures.values()].sort((a, b) => a.creatureId.localeCompare(b.creatureId));

  if (creatureId) {
    const c = catalog.creatures.get(creatureId);
    if (!c) return <div className="panel"><Back to="pokerdex" label="PokerDex" /><p>Unknown creature.</p></div>;
    const cards = cardsForCreature(catalog, c.creatureId);
    return (
      <div>
        <Back to="pokerdex" label="PokerDex" />
        <h1>{c.name} <TypeIcon typeId={c.typeId} size="1.1em" catalog={catalog} /></h1>
        <div className="grid-2">
          <div className="panel" style={{ ['--type-color' as string]: typeInfo(c.typeId).color }}>
            <div className="dex-art"><AssetImage catalog={catalog} assetId={c.refAssetId} alt={`${c.name} reference art`} fallback={<PlaceholderArt label={c.name} sub={c.refAssetId ?? 'master art pending'} />} /></div>
            {[...catalog.assets.values()].filter((a) => a.creature_id === c.creatureId && (a.role === 'expressions' || a.role === 'power_sequence')).map((a) => (
              <DexSheet key={a.asset_id} catalog={catalog} assetId={a.asset_id} label={`${c.name}: ${a.role === 'expressions' ? 'expressions' : 'power sequence'}`} />
            ))}
          </div>
          <div className="panel">
            <dl className="facts">
              <dt>Number</dt><dd>{c.creatureId}</dd>
              <dt>Species</dt><dd>{c.species}</dd>
              <dt>Type</dt><dd>{typeInfo(c.typeId).label}</dd>
              {c.personality && <><dt>Personality</dt><dd>{c.personality}</dd></>}
              {c.power && <><dt>Power</dt><dd>{c.power}</dd></>}
              {c.drawback && <><dt>Defect</dt><dd>{c.drawback}</dd></>}
              {c.status && <><dt>Canon</dt><dd>{c.status} (v{c.canonVersion ?? 0})</dd></>}
            </dl>
            {c.lore && <p className="flavor-text">“{c.lore}”</p>}
          </div>
        </div>
        <h2>Cards featuring {c.name}</h2>
        {owned && <CardGrid items={cards.map((card) => ({ card, quantity: owned.get(card.cardId)?.quantity, owned: !!owned.get(card.cardId)?.quantity }))} catalog={catalog} onOpen={setOpen} hideUnownedArt={!settings.showUnownedArt} />}
        {open && <CardInspect card={open} catalog={catalog} owned={owned?.get(open.cardId)?.quantity ?? 0} onClose={() => setOpen(null)} />}
      </div>
    );
  }

  return (
    <div>
      <h1>PokerDex</h1>
      <HostLine humanId="HUMAN-OATS" screen="pokerdex" />
      <ul className="grid-3" style={{ listStyle: 'none', padding: 0 }}>
        {creatures.map((c) => {
          const n = cardsForCreature(catalog, c.creatureId).filter((k) => owned?.get(k.cardId)?.quantity).length;
          return (
            <li key={c.creatureId} className="panel panel-tight">
              <a href={href(`pokerdex/${c.creatureId}`)} style={{ textDecoration: 'none', color: 'inherit' }}>
                <div className="row gap"><TypeIcon typeId={c.typeId} size="1.5em" catalog={catalog} /><strong>{c.name}</strong></div>
                <div className="small muted">{c.creatureId.replace('PM-C', '#')} · {c.species}</div>
                <div className="small">{c.drawback}</div>
                <div className="small muted">{n} card(s) owned</div>
              </a>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Extra reference sheets appear only once they are approved (or previewed); nothing is shown while pending. */
function DexSheet({ catalog, assetId, label }: { catalog: Catalog; assetId: string; label: string }) {
  const src = useAssetSrc(catalog, assetId);
  if (!src) return null;
  return <figure className="dex-art dex-sheet"><AssetImage catalog={catalog} assetId={assetId} alt={label} fallback={null} /><figcaption className="small muted">{label}</figcaption></figure>;
}
