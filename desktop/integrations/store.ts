import type { StoreComparison, StoreDeal, StoreDeals, StoreGame, StoreOffer } from '../../shared/contracts'

const BASE = 'https://www.cheapshark.com/api/1.0/'
const USER_AGENT = 'RevoniloLauncher/1.0 (https://github.com/100jkoYT/Revonilo-Launcher-OpenSource)'
const record = (value: unknown): Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
const numericId = (value: unknown): value is string => typeof value === 'string' && /^\d{1,12}$/.test(value)
const boundedText = (value: unknown, limit: number): string => typeof value === 'string' ? value.trim().slice(0, limit) : ''
const steamId = (value: unknown) => numericId(value) ? value : null
const imageUrl = (value: unknown): string | null => {
  if (typeof value !== 'string' || value.length > 1500) return null
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && url.hostname === 'shared.fastly.steamstatic.com' && url.port === '' && !url.username && !url.password ? url.href : null
  } catch { return null }
}
export function validStoreQuery(input: unknown): string {
  if (typeof input !== 'string') throw new Error('invalid-store-query')
  const query = input.trim()
  if (query.length < 2 || query.length > 80 || [...query].some(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)) throw new Error('invalid-store-query')
  return query
}
export function validStoreGameId(input: unknown): string {
  if (!numericId(input)) throw new Error('invalid-store-game')
  return input
}
function dealId(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 300) return null
  try {
    const decoded = decodeURIComponent(value)
    return /^[A-Za-z0-9+/=]{1,200}$/.test(decoded) ? decoded : null
  } catch { return null }
}
function money(value: unknown): number | null {
  if (typeof value !== 'string' || !/^\d{1,6}(?:\.\d{1,2})?$/.test(value)) return null
  const amount = Number(value)
  return Number.isFinite(amount) ? amount : null
}
function activeStores(stores: unknown): Map<string, string> {
  if (!Array.isArray(stores)) throw new Error('store-response')
  const names = new Map<string, string>()
  for (const value of stores.slice(0, 100)) {
    const store = record(value)
    const name = boundedText(store.storeName, 80)
    if (numericId(store.storeID) && store.isActive === 1 && name) names.set(store.storeID, name)
  }
  return names
}
export function parseStoreSearch(input: unknown): StoreGame[] {
  if (!Array.isArray(input)) throw new Error('store-response')
  return input.slice(0, 20).flatMap(value => {
    const row = record(value)
    const title = boundedText(row.external, 200)
    return numericId(row.gameID) && title ? [{ id: row.gameID, title, steamId: steamId(row.steamAppID), image: imageUrl(row.thumb) }] : []
  })
}
export function parseStoreOffers(id: string, input: unknown, stores: unknown, now = Date.now()): StoreComparison {
  validStoreGameId(id)
  const result = record(input)
  const info = record(result.info)
  const title = boundedText(info.title, 200)
  if (!title || !Array.isArray(result.deals) || !Array.isArray(stores)) throw new Error('store-response')
  const names = activeStores(stores)
  const offers: StoreOffer[] = []
  const seen = new Set<string>()
  for (const value of result.deals.slice(0, 100)) {
    const deal = record(value)
    const id = dealId(deal.dealID)
    const price = money(deal.price)
    const retail = money(deal.retailPrice)
    const store = typeof deal.storeID === 'string' ? names.get(deal.storeID) : undefined
    if (!id || seen.has(id) || price === null || retail === null || !store) continue
    seen.add(id)
    offers.push({ id, store, price, retail, discount: retail > price && retail > 0 ? Math.round((retail - price) / retail * 100) : 0 })
  }
  offers.sort((a, b) => a.price - b.price || a.store.localeCompare(b.store))
  const history = record(result.cheapestPriceEver)
  const historyDate = typeof history.date === 'number' && Number.isSafeInteger(history.date) && history.date > 0 && history.date <= Math.floor(now / 1000) ? history.date * 1000 : null
  return { game: { id, title, steamId: steamId(info.steamAppID), image: imageUrl(info.thumb) }, offers, fetchedAt: now, historicalLow: money(history.price), historicalAt: historyDate }
}
export function parseFeaturedDeals(input: unknown, stores: unknown, now = Date.now()): StoreDeals {
  if (!Array.isArray(input)) throw new Error('store-response')
  const names = activeStores(stores)
  const results = new Map<string, StoreDeal>()
  for (const value of input.slice(0, 60)) {
    const row = record(value)
    const title = boundedText(row.title, 200)
    const price = money(row.salePrice)
    const retail = money(row.normalPrice)
    const store = typeof row.storeID === 'string' ? names.get(row.storeID) : undefined
    if (!numericId(row.gameID) || !title || price === null || retail === null || !store || retail <= price) continue
    const prior = results.get(row.gameID)
    if (prior && prior.price <= price) continue
    results.set(row.gameID, { game: { id: row.gameID, title, steamId: steamId(row.steamAppID), image: imageUrl(row.thumb) }, store, price, retail, discount: Math.round((retail - price) / retail * 100) })
  }
  return { deals: [...results.values()], fetchedAt: now }
}
async function request(endpoint: string, params?: Record<string, string>): Promise<unknown> {
  const url = new URL(endpoint, BASE)
  for (const [key, value] of Object.entries(params ?? {})) url.searchParams.set(key, value)
  const response = await fetch(url, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' }, signal: AbortSignal.timeout(12000), redirect: 'error' })
  if (!response.ok || Number(response.headers.get('content-length') ?? 0) > 1024 * 1024) throw new Error('store-unavailable')
  if (!response.body) throw new Error('store-response')
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let text = ''
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > 1024 * 1024) { await reader.cancel(); throw new Error('store-response') }
    text += decoder.decode(value, { stream: true })
  }
  return JSON.parse(text + decoder.decode()) as unknown
}
export async function searchStore(input: unknown): Promise<StoreGame[]> {
  const query = validStoreQuery(input)
  return parseStoreSearch(await request('games', { title: query, limit: '20' }))
}
let storeList: { value: unknown; expires: number } | null = null
let storeListRequest: Promise<unknown> | null = null
function getStores(): Promise<unknown> {
  if (storeList && Date.now() < storeList.expires) return Promise.resolve(storeList.value)
  if (storeListRequest) return storeListRequest
  storeListRequest = request('stores').then(value => {
    activeStores(value)
    storeList = { value, expires: Date.now() + 10 * 60 * 1000 }
    return value
  }).finally(() => { storeListRequest = null })
  return storeListRequest
}
let featuredCache: StoreDeals | null = null
let featuredRequest: Promise<StoreDeals> | null = null
export function featuredStoreDeals(): Promise<StoreDeals> {
  if (featuredCache && Date.now() - featuredCache.fetchedAt < 10 * 60 * 1000) return Promise.resolve(featuredCache)
  if (featuredRequest) return featuredRequest
  featuredRequest = Promise.all([request('deals', { sortBy: 'Deal Rating', onSale: '1', pageSize: '60' }), getStores()])
    .then(([deals, stores]) => { featuredCache = parseFeaturedDeals(deals, stores); return featuredCache })
    .finally(() => { featuredRequest = null })
  return featuredRequest
}
export async function storeOffers(input: unknown): Promise<StoreComparison> {
  const id = validStoreGameId(input)
  const [details, stores] = await Promise.all([request('games', { id }), getStores()])
  return parseStoreOffers(id, details, stores)
}
export function storeOfferTarget(comparison: StoreComparison, input: unknown): string {
  if (typeof input !== 'string' || input.length > 200 || Date.now() - comparison.fetchedAt > 30 * 60 * 1000) throw new Error('invalid-store-offer')
  const offer = comparison.offers.find(item => item.id === input)
  if (!offer) throw new Error('invalid-store-offer')
  return 'https://www.cheapshark.com/redirect?dealID=' + encodeURIComponent(offer.id)
}


