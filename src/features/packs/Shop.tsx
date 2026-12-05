import { useState } from 'react';
import { useApp, useData, cryptoRand, newRequestId } from '../../app/store';
import { href, navigate } from '../../app/router';
import { loadPacks, loadOwnership } from '../../adapters/storage/queries';
import * as repo from '../../adapters/storage/repo';
import { packDefinitions, packOdds, eligibleCards, packSize, wrapperFor, type PackDefinition } from '../../domain/economy/packs';
import { directPrice } from '../../domain/economy/rewards';
import { rarityInfo } from '../../domain/catalog/registries';
import { cardsInSet } from '../../domain/catalog/loader';
import type { CardDefinition } from '../../domain/catalog/types';
import { HostLine } from '../../components/Host';
import { Confirm, RpCoin } from '../../components/ui';
import { CardFront } from '../../components/cards/CardFront';
import { CardBack } from '../../components/cards/CardBack';
import { RarityMark } from '../../components/cards/parts';
import { CardArtCatalog } from '../../components/cards/TypeIcon';
import { PackWrapper } from '../../components/cards/PackWrapper';

export function Shop() {
  const { db, catalog, mode, balance, currency, refresh, toast, settings } = useApp();
  const released = [...catalog.cards.values()].filter((c) => c.availability === 'released').length;
  const data = useData(async (d) => ({ packs: await loadPacks(d), owned: await loadOwnership(d, mode) }), [mode]);
  const [buying, setBuying] = useState<{ def: PackDefinition; requestId: string } | null>(null);
  const [buyCard, setBuyCard] = useState<{ card: CardDefinition; requestId: string } | null>(null);
  const [setFilter, setSetFilter] = useState([...catalog.sets.keys()][0] ?? '');
  if (!data) return null;
  const unopened = data.packs.filter((p) => p.status !== 'opened' && p.mode === mode);

  return (
    <div>
      <h1>Packs &amp; Shop</h1>
      <HostLine humanId="HUMAN-MAYO" screen="packs" />
      {settings.demoMode
        ? <p className="notice"><span className="chip demo">DEMO</span> Demo mode is on: cards still waiting for their art can be collected too, into a separate demo inventory. Turn it off in Settings to collect real cards. Points are real points you earned.</p>
        : released === 0
          ? <p className="notice info">No cards are finished yet. Cards become real prizes as soon as their artwork is done.</p>
          : <p className="notice info">{released} of {catalog.cards.size} cards are finished and can be won. More join as their artwork is done.</p>}
      <p><strong><RpCoin />{balance.balance} {currency.short}</strong> to spend. Points never expire. Nothing here is time-limited.</p>

      {unopened.length > 0 && (
        <section className="panel">
          <h2>Unopened packs ({unopened.length})</h2>
          <ul className="plain">{unopened.map((p) => <li key={p.id}><a href={href(`pack/${p.id}`)}>{p.label}</a> <span className="muted small">{p.status === 'opening' ? 'partly opened · resume' : `bought ${new Date(p.acquiredAt).toLocaleDateString()}`}</span></li>)}</ul>
        </section>
      )}

      {packDefinitions.map((def) => {
        const cards = eligibleCards(catalog, def.setIds, mode);
        const odds = packOdds(def, cards);
        const can = odds.available && balance.balance >= def.cost;
        return (
          <section key={def.packDefId} className="panel">
            <div className="row gap-lg" style={{ alignItems: 'flex-start' }}>
              <PackWrapper catalog={catalog} assetId={wrapperFor(def)} label={def.label} count={packSize(def)} />
              <div style={{ flex: 1, minWidth: 240 }}>
                <h2>{def.label}</h2>
                <p>{packSize(def)} cards · {def.cost} {currency.short} · sets: {def.setIds.map((s) => catalog.sets.get(s)?.title ?? s).join(', ')}</p>
                <table className="data odds-table">
                  <caption className="sr-only">Odds per slot</caption>
                  <thead><tr><th>Slot</th><th>Rarity</th><th>Chance</th></tr></thead>
                  <tbody>
                    {odds.slots.map((s) => s.rarities.length ? s.rarities.map((r, j) => (
                      <tr key={`${s.slotIndex}-${r.rarity}`}>
                        <td>{j === 0 ? `${s.count}× ${s.pool}${s.usedPool !== s.pool ? ` (using ${s.usedPool})` : ''}` : ''}</td>
                        <td>{rarityInfo(r.rarity).symbol} {rarityInfo(r.rarity).label} <span className="muted small">({r.cardCount} cards)</span></td>
                        <td>{(r.probability * 100).toFixed(r.probability * 100 % 1 ? 1 : 0)}%</td>
                      </tr>
                    )) : <tr key={s.slotIndex}><td>{s.count}× {s.pool}</td><td colSpan={2}>Nothing eligible</td></tr>)}
                  </tbody>
                </table>
                <p className="muted small">Each card is drawn independently, so duplicates are possible. Rarities with no available cards are left out and the rest are scaled up to 100%. No hidden pity timers.</p>
                {!odds.available && <p className="notice">{odds.reason} You won't be charged.</p>}
                <button className="btn primary" disabled={!can} onClick={() => setBuying({ def, requestId: newRequestId('pack') })}>Redeem for {def.cost} {currency.short}</button>
                {odds.available && balance.balance < def.cost && <p className="muted small">You need {def.cost - balance.balance} more {currency.short}. Save up as long as you like.</p>}
              </div>
            </div>
          </section>
        );
      })}

      <section className="panel">
        <h2>Pick a specific card</h2>
        <p className="muted small">A predictable alternative to packs: save up for exactly the card you want. Prices: standard {directPrice('standard')}, holo {directPrice('holo')}, illustration rare {directPrice('illustration_rare')} {currency.short}. Cards you don't have yet stay face down until they're yours.</p>
        <label htmlFor="shop-set">Set</label>
        <select id="shop-set" value={setFilter} onChange={(e) => setSetFilter(e.target.value)} style={{ maxWidth: 320 }}>{[...catalog.sets.values()].map((s) => <option key={s.setId} value={s.setId}>{s.title}</option>)}</select>
        <ul className="card-grid" style={{ marginTop: 12 }}>
          {cardsInSet(catalog, setFilter).filter((c) => eligibleCards(catalog, [c.setId], mode).includes(c)).map((c) => (
            <li key={c.cardId}>
              {data.owned.get(c.cardId) ? <CardFront card={c} catalog={catalog} /> : <HiddenCard card={c} />}
              <div className="row spread small" style={{ marginTop: 4 }}><span>{c.cardId}{data.owned.get(c.cardId) ? ` · own ${data.owned.get(c.cardId)!.quantity}` : ''}</span></div>
              <button className="btn" style={{ width: '100%' }} disabled={balance.balance < directPrice(c.format)} onClick={() => setBuyCard({ card: c, requestId: newRequestId('card') })}>{directPrice(c.format)} {currency.short}</button>
            </li>
          ))}
        </ul>
      </section>

      {buying && (
        <Confirm title={`Redeem ${buying.def.label}?`} confirmLabel={`Spend ${buying.def.cost} ${currency.short}`} onClose={() => setBuying(null)} onConfirm={async () => {
          const p = await repo.redeemPack(db, catalog, buying.def.packDefId, mode, buying.requestId, cryptoRand());
          refresh(); toast('Pack added to your unopened packs');
          navigate(`pack/${p.id}`);
        }}>
          <p>{packSize(buying.def)} cards for {buying.def.cost} {currency.short}. You'll have {balance.balance - buying.def.cost} {currency.short} left.</p>
          <p className="muted small">The pack is saved unopened. Open it now or any time later{mode === 'demo' ? '. Cards go to your demo inventory' : ''}.</p>
        </Confirm>
      )}
      {buyCard && (
        <Confirm title={`Buy ${buyCard.card.name}?`} confirmLabel={`Spend ${directPrice(buyCard.card.format)} ${currency.short}`} onClose={() => setBuyCard(null)} onConfirm={async () => {
          await repo.buyCard(db, catalog, buyCard.card.cardId, mode, buyCard.requestId);
          refresh(); toast(`${buyCard.card.name} added to your binder`);
        }}>
          <p>{buyCard.card.cardId} · {rarityInfo(buyCard.card.rarity).label}. You'll have {balance.balance - directPrice(buyCard.card.format)} {currency.short} left.</p>
        </Confirm>
      )}
    </div>
  );
}

const FORMAT_LABEL: Record<string, string> = { standard: 'Standard', holo: 'Holo', illustration_rare: 'Illustration rare' };

/** A card you don't own yet: face down, with only its name, rarity and kind showing. */
function HiddenCard({ card }: { card: CardDefinition }) {
  const { catalog } = useApp();
  return (
    <CardArtCatalog.Provider value={catalog}>
      <div className="hidden-card" aria-label={`${card.name}, ${rarityInfo(card.rarity).label}, not revealed yet`}>
        <CardBack catalog={catalog} />
        <div className="hidden-card-label">
          <strong>{card.name}</strong>
          <span className="small"><RarityMark rarity={card.rarity} showLabel /></span>
          <span className="small muted-light">{FORMAT_LABEL[card.format] ?? card.format}</span>
        </div>
      </div>
    </CardArtCatalog.Provider>
  );
}
