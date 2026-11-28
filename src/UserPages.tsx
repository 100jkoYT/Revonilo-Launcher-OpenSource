import { useState, type FormEvent } from 'react'
import { Bookmark, FolderPlus, Heart, LoaderCircle, RefreshCw, Trash2 } from 'lucide-react'
import type { Game, GameCollection, StoreGame, WishlistItem } from '../shared/contracts'
import type { Translate } from './i18n'

export function Wishlist({ items, t, lang, refresh, busy, remove, target, compare }: {
  items: WishlistItem[]; t: Translate; lang: string; refresh: () => void; busy: boolean
  remove: (id: string) => void; target: (id: string, value: number | null) => void; compare: (game: StoreGame) => void
}) {
  return <section className="page user-page">
    <div className="user-heading"><div><h1>{t('Wishlist')}</h1><p className="intro">{t('Save games and set a price target in USD.')}</p></div><button className="secondary-btn" disabled={busy || !items.length} onClick={refresh}>{busy ? <LoaderCircle className="spin" size={16}/> : <RefreshCw size={16}/>} {t('Check prices')}</button></div>
    <p className="user-note">{t('Set a target to receive a notification when the price reaches it. Prices are checked while Revonilo Launcher is running, about every six hours. Notifications depend on your system settings. Prices and availability can vary by region.')}</p>
    {!items.length ? <div className="user-empty"><Heart size={28}/><h2>{t('Your wishlist is empty')}</h2><p>{t('Open a game in Store and add it to your wishlist.')}</p></div> : <div className="wishlist-list">{items.map(item => <WishlistRow key={item.game.id} item={item} t={t} lang={lang} remove={remove} target={target} compare={compare}/>)}</div>}
  </section>
}
function WishlistRow({ item, t, lang, remove, target, compare }: {
  item: WishlistItem; t: Translate; lang: string; remove: (id: string) => void
  target: (id: string, value: number | null) => void; compare: (game: StoreGame) => void
}) {
  const [draft, setDraft] = useState(item.targetPrice === null ? '' : String(item.targetPrice))
  const submit = (event: FormEvent) => {
    event.preventDefault()
    const value = draft.trim() === '' ? null : Number(draft)
    if (value !== null && (!Number.isFinite(value) || value < 0 || value > 100000 || Math.abs(value * 100 - Math.round(value * 100)) > 0.000001)) return
    target(item.game.id, value)
  }
  const shown = item.lastPrice === null ? t('No current price') : new Intl.NumberFormat(lang, { style: 'currency', currency: 'USD' }).format(item.lastPrice)
  return <div className="wishlist-row">
    {item.game.image ? <img src={item.game.image} alt=""/> : <div className="wishlist-placeholder"><Heart size={22}/></div>}
    <div className="wishlist-info"><strong>{item.game.title}</strong><span>{shown}</span><small>{item.lastChecked ? `${t('Checked')} ${new Date(item.lastChecked).toLocaleString(lang)}` : t('Not checked yet')}</small></div>
    <form className="wishlist-target" onSubmit={submit}><label htmlFor={'target-' + item.game.id}>{t('Target price (USD)')}</label><div><input id={'target-' + item.game.id} type="number" min="0" max="100000" step="0.01" value={draft} onChange={event => setDraft(event.target.value)} placeholder={t('Optional')}/><button className="secondary-btn">{t('Save')}</button></div></form>
    <div className="wishlist-actions"><button className="secondary-btn" onClick={() => compare(item.game)}>{t('Compare prices')}</button><button className="icon-btn" title={t('Remove from wishlist')} aria-label={t('Remove from wishlist')} onClick={() => remove(item.game.id)}><Trash2 size={16}/></button></div>
  </div>
}

export function Collections({ collections, games, t, create, remove, membership, details }: {
  collections: GameCollection[]; games: Game[]; t: Translate; create: (name: string) => void; remove: (id: string) => void
  membership: (id: string, gameId: string, included: boolean) => void; details: (id: string) => void
}) {
  const [name, setName] = useState('')
  const submit = (event: FormEvent) => { event.preventDefault(); if (name.trim()) { create(name.trim()); setName('') } }
  return <section className="page user-page">
    <h1>{t('Collections')}</h1><p className="intro">{t('Organize your library into your own groups.')}</p>
    <form className="collection-create" onSubmit={submit}><label className="sr-only" htmlFor="collection-name">{t('Collection name')}</label><input id="collection-name" value={name} maxLength={50} onChange={event => setName(event.target.value)} placeholder={t('Collection name')}/><button className="primary-btn" disabled={!name.trim()}><FolderPlus size={16}/> {t('Create collection')}</button></form>
    {!collections.length ? <div className="user-empty"><Bookmark size={28}/><h2>{t('No collections yet')}</h2><p>{t('Create a collection and add games from your library.')}</p></div> : <div className="collection-list">{collections.map(collection => <CollectionRow key={collection.id} collection={collection} games={games} t={t} remove={remove} membership={membership} details={details}/>)}</div>}
  </section>
}
function CollectionRow({ collection, games, t, remove, membership, details }: {
  collection: GameCollection; games: Game[]; t: Translate; remove: (id: string) => void
  membership: (id: string, gameId: string, included: boolean) => void; details: (id: string) => void
}) {
  const [selected, setSelected] = useState('')
  const [confirm, setConfirm] = useState(false)
  const available = games.filter(game => !collection.gameIds.includes(game.id))
  return <article className="collection-card"><div className="collection-title"><div><h2>{collection.name}</h2><small>{collection.gameIds.length} {t('games')}</small></div><button className="icon-btn" aria-label={t('Delete collection')} title={t('Delete collection')} onClick={() => setConfirm(!confirm)}><Trash2 size={16}/></button></div>
    {confirm && <div className="collection-confirm"><span>{t('Delete this collection? Games stay in your library.')}</span><button className="secondary-btn" onClick={() => setConfirm(false)}>{t('Cancel')}</button><button className="secondary-btn" onClick={() => remove(collection.id)}>{t('Delete')}</button></div>}
    {collection.gameIds.length > 0 && <div className="collection-games">{collection.gameIds.map(id => { const game = games.find(item => item.id === id); return <div key={id}><button disabled={!game} onClick={() => game && details(game.id)}>{game?.title ?? t('Game no longer in library')}</button><button className="icon-btn" aria-label={t('Remove from collection')} title={t('Remove from collection')} onClick={() => membership(collection.id, id, false)}><Trash2 size={14}/></button></div> })}</div>}
    <div className="collection-add"><label className="sr-only" htmlFor={'add-' + collection.id}>{t('Choose a game')}</label><select id={'add-' + collection.id} value={selected} onChange={event => setSelected(event.target.value)}><option value="">{t('Choose a game')}</option>{available.map(game => <option key={game.id} value={game.id}>{game.title}</option>)}</select><button className="secondary-btn" disabled={!available.some(game => game.id === selected)} onClick={() => { membership(collection.id, selected, true); setSelected('') }}>{t('Add game')}</button></div>
  </article>
}
