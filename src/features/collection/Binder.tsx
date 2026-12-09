import { useMemo, useState } from 'react';
import { useApp, useData, newRequestId } from '../../app/store';
import { href } from '../../app/router';
import { loadOwnership } from '../../adapters/storage/queries';
import * as repo from '../../adapters/storage/repo';
import { registries, rarityInfo, typeInfo, formatInfo } from '../../domain/catalog/registries';
import { exchangeValue, priceKey } from '../../domain/economy/rewards';
import { useShopPrices } from '../../adapters/sync/prices';
import type { CardDefinition } from '../../domain/catalog/types';
import { CardGrid } from '../../components/cards/CardGrid';
import { CardInspect } from '../../components/cards/CardInspect';
import { HostLine } from '../../components/Host';
import { Confirm } from '../../components/ui';

export function Binder() {
  const { db, catalog, mode, refresh, toast, currency } = useApp();
  useShopPrices();
  const owned = useData((d) => loadOwnership(d, mode), [mode]);
  const [set, setSet] = useState('all');
  const [type, setType] = useState('all');
  const [rarity, setRarity] = useState('all');
  const [format, setFormat] = useState('all');
  const [show, setShow] = useState<'all' | 'owned' | 'missing' | 'favorites'>('all');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<'number' | 'name' | 'rarity'>('number');
  const [open, setOpen] = useState<CardDefinition | null>(null);
  const [exchange, setExchange] = useState<{ card: CardDefinition; requestId: string; qty: number } | null>(null);

  const all = useMemo(() => [...catalog.cards.values()], [catalog]);
  if (!owned) return null;
  // Cards you haven't found stay secret: rarity, format and species filters and the
  // rarity sort only see cards you own, so they can't hint at what a missing card is.
  const has = (c: CardDefinition) => !!owned.get(c.cardId)?.quantity;
  const rank = (c: CardDefinition) => (has(c) ? rarityInfo(c.rarity).order : -1);
  const items = all
    .filter((c) => (set === 'all' || c.setId === set) && (type === 'all' || c.typeId === type) && (rarity === 'all' || (has(c) && c.rarity === rarity)) && (format === 'all' || (has(c) && c.format === format)))
    .filter((c) => !q || `${c.name} ${c.cardId} ${has(c) ? c.species ?? '' : ''}`.toLowerCase().includes(q.toLowerCase()))
    .filter((c) => { const o = owned.get(c.cardId); return show === 'all' || (show === 'owned' ? !!o?.quantity : show === 'missing' ? !o?.quantity : !!o?.favorite); })
    .sort((a, b) => sort === 'name' ? a.name.localeCompare(b.name) : sort === 'rarity' ? rank(b) - rank(a) || a.cardId.localeCompare(b.cardId) : a.setId.localeCompare(b.setId) || a.collectorNumber - b.collectorNumber)
    .map((card) => { const o = owned.get(card.cardId); return { card, quantity: o?.quantity, favorite: o?.favorite, owned: !!o?.quantity }; });

  const sets = [...catalog.sets.values()];
  const openOwn = open ? owned.get(open.cardId) : undefined;

  return (
    <div>
      <h1>Binder {mode === 'demo' && <span className="chip demo">DEMO inventory</span>}</h1>
      <HostLine humanId="HUMAN-BAGEL" screen="collection" pose="pose1" />
      <section className="panel">
        {sets.map((s) => {
          const inSet = all.filter((c) => c.setId === s.setId);
          const have = inSet.filter((c) => owned.get(c.cardId)?.quantity).length;
          return (
            <div key={s.setId} style={{ marginBottom: 8 }}>
              <div className="row spread small"><strong>{s.title} ({s.setId})</strong><span>{have} / {inSet.length} collected{s.status ? ` · ${s.status}` : ''}</span></div>
              <div className="set-progress" role="progressbar" aria-label={`${s.title} completion`} aria-valuemin={0} aria-valuemax={inSet.length} aria-valuenow={have}><div style={{ width: `${(have / Math.max(inSet.length, 1)) * 100}%` }} /></div>
            </div>
          );
        })}
      </section>
      <section className="panel filters" aria-label="Filters">
        <div><label htmlFor="bf-q">Search</label><input id="bf-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name or number" /></div>
        <div><label htmlFor="bf-show">Show</label><select id="bf-show" value={show} onChange={(e) => setShow(e.target.value as typeof show)}><option value="all">All</option><option value="owned">Owned</option><option value="missing">Missing</option><option value="favorites">Favorites</option></select></div>
        <div><label htmlFor="bf-set">Set</label><select id="bf-set" value={set} onChange={(e) => setSet(e.target.value)}><option value="all">All sets</option>{sets.map((s) => <option key={s.setId} value={s.setId}>{s.title}</option>)}</select></div>
        <div><label htmlFor="bf-type">Type</label><select id="bf-type" value={type} onChange={(e) => setType(e.target.value)}><option value="all">All types</option>{Object.keys(registries.types).map((t) => <option key={t} value={t}>{typeInfo(t).label}</option>)}</select></div>
        <div><label htmlFor="bf-rar">Rarity</label><select id="bf-rar" value={rarity} onChange={(e) => setRarity(e.target.value)}><option value="all">All rarities</option>{Object.keys(registries.rarities).map((r) => <option key={r} value={r}>{rarityInfo(r).label}</option>)}</select></div>
        <div><label htmlFor="bf-fmt">Format</label><select id="bf-fmt" value={format} onChange={(e) => setFormat(e.target.value)}><option value="all">All formats</option>{Object.keys(registries.formats).map((f) => <option key={f} value={f}>{formatInfo(f).label}</option>)}</select></div>
        <div><label htmlFor="bf-sort">Sort</label><select id="bf-sort" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}><option value="number">Set number</option><option value="name">Name</option><option value="rarity">Rarity</option></select></div>
      </section>
      <p className="muted small">{items.length} card(s). Cards you haven't found yet show only their name until a pack, prize or the shop gives them to you.</p>
      <CardGrid items={items} catalog={catalog} onOpen={setOpen} />

      {open && (
        <CardInspect card={open} catalog={catalog} owned={openOwn?.quantity ?? 0} onClose={() => setOpen(null)} actions={
          <div className="stack" style={{ marginTop: 12 }}>
            {openOwn?.quantity ? (
              <div className="row gap">
                <button className="btn" onClick={async () => { await repo.toggleFavorite(db, mode, open.cardId); refresh(); }}>{openOwn.favorite ? '♥ Unfavorite' : '♡ Favorite'}</button>
                <button className="btn" disabled={openOwn.quantity < 2} onClick={() => setExchange({ card: open, requestId: newRequestId('ex'), qty: 1 })}>Exchange a spare ({exchangeValue(priceKey(open))} {currency.short})</button>
              </div>
            ) : <a className="btn" href={href('shop')}>Find it in the shop</a>}
            {openOwn && openOwn.quantity < 2 && openOwn.quantity > 0 && <p className="muted small">Only spare copies can be exchanged; your last copy always stays.</p>}
          </div>
        } />
      )}
      {exchange && (
        <Confirm title={`Exchange spare ${exchange.card.name}?`} confirmLabel={`Exchange ${exchange.qty} for ${exchangeValue(priceKey(exchange.card)) * exchange.qty} ${currency.short}`} onClose={() => setExchange(null)} onConfirm={async () => {
          const r = await repo.exchangeDuplicates(db, catalog, exchange.card.cardId, mode, exchange.qty, exchange.requestId);
          refresh(); toast(`+${r.credited} ${currency.short}`);
        }}>
          <p>You have {owned.get(exchange.card.cardId)?.quantity} copies. Exchanging removes {exchange.qty}; at least one always stays in your binder.</p>
          <label htmlFor="ex-q">How many</label>
          <input id="ex-q" type="number" min={1} max={(owned.get(exchange.card.cardId)?.quantity ?? 1) - 1} value={exchange.qty} onChange={(e) => setExchange({ ...exchange, qty: Math.max(1, Math.min((owned.get(exchange.card.cardId)?.quantity ?? 1) - 1, Number(e.target.value) || 1)) })} />
        </Confirm>
      )}
    </div>
  );
}
