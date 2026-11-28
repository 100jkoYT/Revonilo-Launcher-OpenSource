import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowLeft, ArrowUpRight, LoaderCircle, Search, ShoppingBag, SlidersHorizontal, Sparkles, Tag } from 'lucide-react'
import type { HubAPI, StoreComparison, StoreDeals, StoreGame, WishlistItem } from '../shared/contracts'
import type { Translate } from './i18n'

export function Store({ api, t, lang, wishlist, toggleWishlist, initialGame }: { api: HubAPI; t: Translate; lang: string; wishlist: WishlistItem[]; toggleWishlist: (game: StoreGame, saved: boolean) => void; initialGame: StoreGame | null }) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<StoreGame[]>([])
  const [comparison, setComparison] = useState<StoreComparison | null>(null)
  const [searched, setSearched] = useState(false)
  const [loading, setLoading] = useState<'search' | 'offers' | null>(null)
  const [error, setError] = useState(false)
  const [opening, setOpening] = useState<string | null>(null)
  const [featured, setFeatured] = useState<StoreDeals | null>(null)
  const [featuredError, setFeaturedError] = useState(false)
  const [featuredLoading, setFeaturedLoading] = useState(true)
  const [featuredAttempt, setFeaturedAttempt] = useState(0)
  const [filter, setFilter] = useState<'all' | 'under10' | 'big' | 'free'>('all')
  const [sort, setSort] = useState<'featured' | 'price' | 'discount'>('featured')
  const serial = useRef(0)
  const price = (amount: number) => new Intl.NumberFormat(lang, { style: 'currency', currency: 'USD' }).format(amount)
  useEffect(() => {
    let active = true
    setFeaturedLoading(true); setFeaturedError(false)
    void api.featuredStoreDeals().then(data => { if (active) setFeatured(data) }).catch(() => { if (active) setFeaturedError(true) }).finally(() => { if (active) setFeaturedLoading(false) })
    return () => { active = false }
  }, [api, featuredAttempt])
  const deals = (featured?.deals ?? []).filter(deal => filter === 'all' || (filter === 'under10' && deal.price < 10) || (filter === 'big' && deal.discount >= 75) || (filter === 'free' && deal.price === 0))
  if (sort === 'price') deals.sort((a, b) => a.price - b.price)
  if (sort === 'discount') deals.sort((a, b) => b.discount - a.discount)
  const search = async (event: FormEvent) => {
    event.preventDefault()
    if (query.trim().length < 2 || query.trim().length > 80) return
    const token = ++serial.current
    setLoading('search'); setError(false); setComparison(null); setSearched(true)
    try { const games = await api.searchStore(query.trim()); if (serial.current === token) setResults(games) }
    catch { if (serial.current === token) { setError(true); setResults([]) } }
    finally { if (serial.current === token) setLoading(null) }
  }
  const select = async (game: StoreGame) => {
    const token = ++serial.current
    setLoading('offers'); setError(false); setComparison(null)
    try { const data = await api.storeOffers(game.id); if (serial.current === token) setComparison(data) }
    catch { if (serial.current === token) setError(true) }
    finally { if (serial.current === token) setLoading(null) }
  }
  useEffect(() => {
    if (initialGame) void select(initialGame)
    // A requested game is selected once when this Store page opens.
  }, [initialGame])
  const buy = async (offerId: string) => {
    if (!comparison || opening) return
    setOpening(offerId); setError(false)
    try { await api.openStoreOffer(comparison.game.id, offerId) }
    catch { setError(true) }
    finally { setOpening(null) }
  }
  return <section className="page store-page">
    <div className="store-heading"><div><span className="store-eyebrow"><ShoppingBag size={14}/>{t('DISCOVER YOUR NEXT GAME')}</span><h1>{t('Store')}</h1><p className="intro">{t('Compare prices across available PC game stores.')}</p></div><span className="store-source">{t('Powered by CheapShark')}</span></div>
    <form className="store-search" onSubmit={event => void search(event)}>
      <Search size={20}/><input value={query} onChange={event => setQuery(event.target.value)} maxLength={80} placeholder={t('Search for a game title')} aria-label={t('Search for a game title')}/>
      <button className="primary-btn" disabled={query.trim().length < 2 || loading !== null}>{loading === 'search' ? <LoaderCircle className="spin" size={16}/> : <Search size={16}/>} {t('Search')}</button>
    </form>
    <p className="store-notice">{t('Prices are in USD and may differ in your region. Availability and prices can change; check the store before buying.')}</p>
    {error && <div className="scan-warning">{t('The store could not be loaded or opened. Check your connection and try again.')}</div>}
    {loading === 'offers' && <div className="store-state"><LoaderCircle className="spin"/><p>{t('Finding available offers…')}</p></div>}
    {!loading && comparison && <div className="store-details">
      <button className="store-back" onClick={() => { ++serial.current; setComparison(null); setError(false) }}><ArrowLeft size={15}/> {t('Back to results')}</button>
      <div className="store-game-head">{comparison.game.image ? <img src={comparison.game.image} alt=""/> : <span className="store-art-placeholder"><ShoppingBag size={26}/></span>}<div><span className="store-eyebrow">{t('PRICE COMPARISON')}</span><h2>{comparison.game.title}</h2><p>{t('Only participating stores with available offers are shown.')}</p></div></div>
      <button className="secondary-btn store-wishlist-button" onClick={() => toggleWishlist(comparison.game, wishlist.some(item => item.game.id === comparison.game.id))}><Tag size={15}/> {t(wishlist.some(item => item.game.id === comparison.game.id) ? 'Remove from wishlist' : 'Add to wishlist')}</button>
      {comparison.offers.length > 0 && <div className="store-best-summary"><div><span>{t('Best listed price')}</span><strong>{price(comparison.offers[0].price)}</strong><small>{t('from')} {comparison.offers[0].store}</small></div><div><span>{t('Stores compared')}</span><strong>{comparison.offers.length}</strong><small>{t('Available offers')}</small></div>{comparison.historicalLow != null && <div><span>{t('Historical low')}</span><strong>{price(comparison.historicalLow)}</strong><small>{comparison.historicalAt ? new Date(comparison.historicalAt).toLocaleDateString(lang) : t('Date unavailable')}</small></div>}<button className="secondary-btn" onClick={() => void select(comparison.game)}>{t('Refresh prices')}</button></div>}
      {comparison.historicalLow != null && <p className="store-sample-note">{t('Historical low reported by CheapShark; it may not be available now.')}</p>}
      <div className="store-offers-head"><h3>{t('Available offers')}</h3><span>{t('Checked')} {new Date(comparison.fetchedAt).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' })}</span></div>
      {comparison.offers.length === 0 ? <div className="store-state"><Tag/><p>{t('No offers are currently available from this provider.')}</p></div> : <div className="store-offers">{comparison.offers.map(offer => <div className="store-offer" key={offer.id}>
        <span className="store-offer-icon"><ShoppingBag size={18}/></span><div className="store-offer-name"><strong>{offer.store}</strong><small>{t('Opens the store in your browser')}</small></div>
        {offer.price === comparison.offers[0].price && <span className="store-best">{t('Lowest price')}</span>}{offer.discount > 0 && <span className="store-discount">−{offer.discount}%</span>}
        <div className="store-price"><strong>{price(offer.price)}</strong>{offer.discount > 0 && <del>{price(offer.retail)}</del>}</div>
        <button className="secondary-btn" disabled={opening !== null} onClick={() => void buy(offer.id)}>{opening === offer.id ? <LoaderCircle className="spin" size={15}/> : <ArrowUpRight size={15}/>} {t('Buy')}</button>
      </div>)}</div>}
    </div>}
    {!loading && !comparison && !searched && <div className="store-discover">
      <div className="store-discover-heading"><div><span className="store-eyebrow"><Sparkles size={14}/> {t('DISCOVER DEALS')}</span><h2>{t('Offers worth exploring')}</h2><p>{t('Browse a selection of discounted games from participating stores.')}</p></div>{featured && <span>{t('Checked')} {new Date(featured.fetchedAt).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' })}</span>}</div>
      <div className="store-filters" aria-label={t('Filter offers')}><div className="store-filter-group">{([['all', 'All offers'], ['under10', 'Under $10'], ['big', '75% off or more'], ['free', 'Free']] as const).map(([value, label]) => <button key={value} className={filter === value ? 'active' : ''} aria-pressed={filter === value} onClick={() => setFilter(value)}>{t(label)}</button>)}</div><label><SlidersHorizontal size={15}/><span className="sr-only">{t('Sort offers')}</span><select value={sort} onChange={event => setSort(event.target.value as typeof sort)}><option value="featured">{t('Featured')}</option><option value="price">{t('Lowest price first')}</option><option value="discount">{t('Biggest discount')}</option></select></label></div>
      {featuredLoading && <div className="store-state"><LoaderCircle className="spin"/><p>{t('Loading offers…')}</p></div>}
      {!featuredLoading && featuredError && <div className="store-state"><p>{t('Offers are unavailable right now. You can still search for a game.')}</p><button className="secondary-btn" onClick={() => setFeaturedAttempt(value => value + 1)}>{t('Retry')}</button></div>}
      {!featuredLoading && !featuredError && deals.length === 0 && <div className="store-state"><Tag/><p>{t('No offers match this filter.')}</p></div>}
      {!featuredLoading && !featuredError && deals.length > 0 && <><div className="store-feature-grid">{deals.map(deal => <button className="store-feature-card" key={deal.game.id} onClick={() => void select(deal.game)}>
        <div className="store-feature-art">{deal.game.image ? <img src={deal.game.image} alt=""/> : <span className="store-result-placeholder"><ShoppingBag size={26}/></span>}<span className="store-feature-discount">−{deal.discount}%</span></div>
        <div className="store-feature-body"><strong>{deal.game.title}</strong><small>{t('Offer at')} {deal.store}</small><div><span>{t('Deal price')}</span><b>{price(deal.price)}</b></div></div>
      </button>)}</div><p className="store-sample-note">{t('These are featured offers, not necessarily the lowest price. Select a game to compare available sellers.')}</p></>}
    </div>}
    {!loading && !comparison && !error && searched && results.length === 0 && <div className="store-state"><Search/><h2>{t('No games found')}</h2><p>{t('Try another title or check the spelling.')}</p></div>}
    {!loading && !comparison && results.length > 0 && <><div className="store-offers-head"><h3>{t('Search results')}</h3><span>{results.length} {t('games')}</span></div><div className="store-results">{results.map(game => <button className="store-result" key={game.id} onClick={() => void select(game)}>{game.image ? <img src={game.image} alt=""/> : <span className="store-result-placeholder"><ShoppingBag size={23}/></span>}<span><strong>{game.title}</strong><small>{t('Compare prices')} <ArrowUpRight size={13}/></small></span></button>)}</div></>}
  </section>
}
