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
import { CardFront } from '../../components/cards/CardFront';
import { HiddenCard } from '../../components/cards/HiddenCard';
import { dexProgress } from '../../domain/catalog/dex';
import { CardInspect } from '../../components/cards/CardInspect';
import { HostLine } from '../../components/Host';
import { Back } from '../../components/ui';

/**
 * Entries unlock as you collect. Locked (no card of it yet): only the name and type
 * icon. Unlocked: its facts and lore, and its cards (ones you don't have stay face
 * down). Concept art and reference sheets: only once you have every one of its cards.
 * `inspirationInternal` is internal and never shown.
 */
export function PokerDex({ creatureId }: { creatureId?: string }) {
  const { catalog, mode } = useApp();
  const owned = useData((d) => loadOwnership(d, mode), [mode]);
  const [open, setOpen] = useState<CardDefinition | null>(null);
  const creatures = [...catalog.creatures.values()].sort((a, b) => a.creatureId.localeCompare(b.creatureId));

  if (creatureId) {
    const c = catalog.creatures.get(creatureId);
    if (!c) return <div className="panel"><Back to="pokerdex" label="PokerDex" /><p>Unknown creature.</p></div>;
    const cards = cardsForCreature(catalog, c.creatureId);
    if (!owned) return null;
    const prog = dexProgress(cards, owned);
    if (!prog.unlocked) {
      return (
        <div>
          <Back to="pokerdex" label="PokerDex" />
          <h1>{c.name} <TypeIcon typeId={c.typeId} size="1.1em" catalog={catalog} /></h1>
          <p className="panel">Not discovered yet. Collect any {c.name} card, from a pack, the shop or a prize, to unlock this entry.</p>
        </div>
      );
    }
    return (
      <div>
        <Back to="pokerdex" label="PokerDex" />
        <h1>{c.name} <TypeIcon typeId={c.typeId} size="1.1em" catalog={catalog} /></h1>
        <div className="grid-2">
          <div className="panel" style={{ ['--type-color' as string]: typeInfo(c.typeId).color }}>
            {prog.complete ? (
              <>
                <div className="dex-art"><AssetImage catalog={catalog} assetId={c.refAssetId} alt={`${c.name} reference art`} fallback={<PlaceholderArt label={c.name} sub={c.refAssetId ?? 'master art pending'} />} /></div>
                {[...catalog.assets.values()].filter((a) => a.creature_id === c.creatureId && (a.role === 'expressions' || a.role === 'power_sequence')).map((a) => (
                  <DexSheet key={a.asset_id} catalog={catalog} assetId={a.asset_id} label={`${c.name}: ${a.role === 'expressions' ? 'expressions' : 'power sequence'}`} />
                ))}
              </>
            ) : (
              <div className="dex-locked-art"><p><strong>Concept art locked</strong></p><p className="small">Collect all {prog.total} {c.name} cards to reveal it. You have {prog.owned} of {prog.total}.</p></div>
            )}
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
        <ul className="card-grid">
          {cards.map((card) => {
            const q = owned.get(card.cardId)?.quantity ?? 0;
            return <li key={card.cardId}>{q ? <button className="card-button" onClick={() => setOpen(card)} aria-label={`Inspect ${card.name}`}><CardFront card={card} catalog={catalog} /></button> : <HiddenCard card={card} catalog={catalog} look="silhouette" />}<div className="card-caption"><span>{card.cardId}</span>{q ? (q > 1 ? <span className="qty">×{q}</span> : null) : <span className="muted">not found yet</span>}</div></li>;
          })}
        </ul>
        {open && <CardInspect card={open} catalog={catalog} owned={owned?.get(open.cardId)?.quantity ?? 0} onClose={() => setOpen(null)} />}
      </div>
    );
  }

  return (
    <div>
      <h1>PokerDex</h1>
      <HostLine humanId="HUMAN-OATS" screen="pokerdex" pose="pose2" />
      <ul className="grid-3" style={{ listStyle: 'none', padding: 0 }}>
        {creatures.map((c) => {
          const prog = owned ? dexProgress(cardsForCreature(catalog, c.creatureId), owned) : null;
          return (
            <li key={c.creatureId} className={`panel panel-tight ${prog?.unlocked ? '' : 'dex-locked'}`}>
              <a href={href(`pokerdex/${c.creatureId}`)} style={{ textDecoration: 'none', color: 'inherit' }}>
                <div className="row gap"><TypeIcon typeId={c.typeId} size="1.5em" catalog={catalog} /><strong>{c.name}</strong></div>
                {prog?.unlocked ? (
                  <>
                    <div className="small muted">{c.creatureId.replace('PM-C', '#')} · {c.species}</div>
                    <div className="small">{c.drawback}</div>
                    <div className="small muted">{prog.owned} of {prog.total} cards{prog.complete ? ' · complete' : ''}</div>
                  </>
                ) : <div className="small muted">Not discovered yet</div>}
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
