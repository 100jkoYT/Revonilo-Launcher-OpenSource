export const platformNames = {
  steam: 'Steam', epic: 'Epic Games', ubisoft: 'Ubisoft Connect', ea: 'EA App',
  battlenet: 'Battle.net', rockstar: 'Rockstar Games', gog: 'GOG Galaxy',
  xbox: 'Xbox / Microsoft Store', manual: 'Manual',
} as const
export type Platform = keyof typeof platformNames
export const platformIds = Object.keys(platformNames) as Platform[]
export type SessionState = 'idle' | 'starting' | 'running' | 'closing'
export type Language = 'en' | 'sl'
export interface Game {
  id: string
  title: string
  customTitle: boolean
  platform: Platform
  installed: boolean
  favorite: boolean
  hiddenFromHome: boolean
  lastPlayed: number
  seconds: number
  size: number
  cover: string | null
  hero: string | null
  location: string
  running: boolean
  session: SessionState
  customCover: boolean
  steamSeconds: number | null
}
export interface Settings {
  language: Language
  theme: 'dark' | 'light'
  accent: string
  startup: boolean
  tray: boolean
  refresh: 'startup' | 'manual' | 'periodic'
  directories: string[]
}
export const defaults: Settings = {
  language: 'en',
  theme: 'dark',
  accent: '#7c3aed',
  startup: true,
  tray: true,
  refresh: 'startup',
  directories: [],
}
export type Preference = Exclude<keyof Settings, 'directories'>
export interface Transfer {
  id: string
  title: string
  state: 'downloading' | 'paused' | 'staging'
  completed: number
  total: number
}
export interface Snapshot {
  version: string
  os: 'windows' | 'linux'
  games: Game[]
  settings: Settings
  lastScan: number
  warnings: string[]
  transfers: Transfer[]
  scanning: boolean
  update: UpdateStatus
  totalSeconds: number
  wishlist: WishlistItem[]
  collections: GameCollection[]
  notes: Record<string, string>
}
export type UpdateStatus = 'unconfigured' | 'checking' | 'current' | 'downloading' | 'ready' | 'error'
export interface StoreGame { id: string; title: string; steamId: string | null; image: string | null }
export interface StoreOffer { id: string; store: string; price: number; retail: number; discount: number }
export interface StoreComparison { game: StoreGame; offers: StoreOffer[]; fetchedAt: number; historicalLow: number | null; historicalAt: number | null }
export interface StoreDeal { game: StoreGame; store: string; price: number; retail: number; discount: number }
export interface StoreDeals { deals: StoreDeal[]; fetchedAt: number }
export interface WishlistItem { game: StoreGame; targetPrice: number | null; lastPrice: number | null; lastChecked: number | null; alerted: boolean }
export interface GameCollection { id: string; name: string; gameIds: string[] }
export interface HubAPI {
  snapshot(): Promise<Snapshot>
  refresh(): Promise<void>
  importGame(): Promise<string | null>
  removeGame(id: string): Promise<void>
  hideFromHome(id: string, hidden: boolean): Promise<void>
  uninstallGame(id: string): Promise<void>
  checkUpdate(): Promise<void>
  installUpdate(): Promise<void>
  searchStore(query: string): Promise<StoreGame[]>
  featuredStoreDeals(): Promise<StoreDeals>
  storeOffers(id: string): Promise<StoreComparison>
  openStoreOffer(gameId: string, offerId: string): Promise<void>
  wishlistAdd(gameId: string): Promise<void>
  wishlistRemove(gameId: string): Promise<void>
  wishlistTarget(gameId: string, target: number | null): Promise<void>
  wishlistRefresh(): Promise<{ checked: number; failed: number }>
  collectionCreate(name: string): Promise<void>
  collectionDelete(id: string): Promise<void>
  collectionGame(id: string, gameId: string, included: boolean): Promise<void>
  setGameNote(id: string, note: string): Promise<void>
  setGameTitle(id: string, title: string | null): Promise<void>
  favorite(id: string, value: boolean): Promise<void>
  launch(id: string): Promise<void>
  exitGame(id: string): Promise<void>
  install(id: string): Promise<void>
  cover(id: string): Promise<void>
  resetCover(id: string): Promise<void>
  achievements(id: string): Promise<AchievementData | null>
  preference(key: Preference, value: string | boolean): Promise<void>
  addDirectory(): Promise<void>
  removeDirectory(index: number): Promise<void>
  window(action: 'minimize' | 'maximize' | 'close'): Promise<void>
  onChange(callback: () => void): () => void
}
export interface Achievement {
  id: string
  name: string
  description: string
  unlocked: boolean
  percent: number | null
}
export interface AchievementData {
  unlocked: number
  total: number
  items: Achievement[]
}
