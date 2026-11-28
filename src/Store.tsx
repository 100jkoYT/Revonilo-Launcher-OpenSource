import { useRef, useState, type FormEvent } from 'react'
import { ArrowLeft, ArrowUpRight, LoaderCircle, Search, ShoppingBag, Tag } from 'lucide-react'
import type { HubAPI, StoreComparison, StoreGame } from '../shared/contracts'
import type { Translate } from './i18n'

export function Store({ api, t, lang }: { api: HubAPI; t: Translate; lang: string }) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<StoreGame[]>([])
  const [comparison, setComparison] = useState<StoreComparison | null>(null)
  const [searched, setSearched] = useState(false)
  const [loading, setLoading] = useState<'search' | 'offers' | null>(null)
  const [error, setError] = useState(false)
  const [opening, setOpening] = useState<string | null>(null)
  const serial = useRef(0)
  const price = (amount: number) => new Intl.NumberFormat(lang, { style: 'currency', currency: 'USD' }).format(amount)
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
      <div className="store-offers-head"><h3>{t('Available offers')}</h3><span>{t('Checked')} {new Date(comparison.fetchedAt).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' })}</span></div>
      {comparison.offers.length === 0 ? <div className="store-state"><Tag/><p>{t('No offers are currently available from this provider.')}</p></div> : <div className="store-offers">{comparison.offers.map(offer => <div className="store-offer" key={offer.id}>
        <span className="store-offer-icon"><ShoppingBag size={18}/></span><div className="store-offer-name"><strong>{offer.store}</strong><small>{offer.steam ? t('Opens Steam when available') : t('Opens the store in your browser')}</small></div>
        {offer.price === comparison.offers[0].price && <span className="store-best">{t('Lowest price')}</span>}{offer.discount > 0 && <span className="store-discount">−{offer.discount}%</span>}
        <div className="store-price"><strong>{price(offer.price)}</strong>{offer.discount > 0 && <del>{price(offer.retail)}</del>}</div>
        <button className="secondary-btn" disabled={opening !== null} onClick={() => void buy(offer.id)}>{opening === offer.id ? <LoaderCircle className="spin" size={15}/> : <ArrowUpRight size={15}/>} {t('Buy')}</button>
      </div>)}</div>}
    </div>}
    {!loading && !comparison && !error && !searched && <div className="store-state store-welcome"><span><Search size={26}/></span><h2>{t('Find your next game')}</h2><p>{t('Search for a title to compare prices from participating stores.')}</p></div>}
    {!loading && !comparison && !error && searched && results.length === 0 && <div className="store-state"><Search/><h2>{t('No games found')}</h2><p>{t('Try another title or check the spelling.')}</p></div>}
    {!loading && !comparison && results.length > 0 && <><div className="store-offers-head"><h3>{t('Search results')}</h3><span>{results.length} {t('games')}</span></div><div className="store-results">{results.map(game => <button className="store-result" key={game.id} onClick={() => void select(game)}>{game.image ? <img src={game.image} alt=""/> : <span className="store-result-placeholder"><ShoppingBag size={23}/></span>}<span><strong>{game.title}</strong><small>{t('Compare prices')} <ArrowUpRight size={13}/></small></span></button>)}</div></>}
  </section>
}
