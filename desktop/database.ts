import { DatabaseSync } from 'node:sqlite'
import type { Entry, Scan } from './model'
import {
  defaults,
  type Game,
  type Settings,
  type Preference,
  type Transfer,
  type SessionState,
  type StoreGame,
  type WishlistItem,
  type GameCollection,
} from '../shared/contracts'

type Row = Omit<Entry, 'installed'> & {
  installed: number
  favorite: number
  seconds: number
  customCover: string | null
}
export interface DataProtection {
  encrypt(value: string): string
  decrypt(value: string): string
}
export function validatePreference(
  key: unknown,
  value: unknown,
): asserts key is Preference {
  const choices: Record<string, readonly unknown[]> = {
    language: ['en', 'sl'],
    theme: ['dark', 'light'],
    startup: [true, false],
    tray: [true, false],
    refresh: ['startup', 'manual', 'periodic'],
  }
  if (
    key === 'accent' &&
    typeof value === 'string' &&
    /^#[0-9a-f]{6}$/i.test(value)
  )
    return
  if (
    typeof key !== 'string' ||
    !Object.hasOwn(choices, key) ||
    !choices[key].includes(value)
  )
    throw new Error('invalid-setting')
}
export class Library {
  private db: DatabaseSync
  constructor(file: string, private protection?: DataProtection) {
    this.db = new DatabaseSync(file)
    this.db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=4000; PRAGMA secure_delete=ON;')
    this.db.exec(
      'CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);' +
        'CREATE TABLE IF NOT EXISTS games (id TEXT PRIMARY KEY, platform TEXT NOT NULL, title TEXT NOT NULL, location TEXT NOT NULL, target TEXT NOT NULL, installed INTEGER NOT NULL, size INTEGER NOT NULL, lastPlayed INTEGER NOT NULL DEFAULT 0, cover TEXT, hero TEXT, customCover TEXT, favorite INTEGER NOT NULL DEFAULT 0, seconds INTEGER NOT NULL DEFAULT 0);',
    )
    if (protection) this.protectExistingData()
  }
  private encode(value: string) { return this.protection ? this.protection.encrypt(value) : value }
  private decode(value: string) { return this.protection ? this.protection.decrypt(value) : value }
  private protectExistingData() {
    if (this.setting('protectedDataV1') === true) return
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const meta = this.db.prepare('SELECT key, value FROM meta').all()
      const updateMeta = this.db.prepare('UPDATE meta SET value=? WHERE key=?')
      for (const row of meta) updateMeta.run(this.encode(this.decode(String(row.value))), String(row.key))
      const rows = this.db.prepare('SELECT id,title,location,target,cover,hero,customCover FROM games').all()
      const update = this.db.prepare('UPDATE games SET title=?,location=?,target=?,cover=?,hero=?,customCover=? WHERE id=?')
      for (const row of rows) {
        const protectedValue = (value: unknown) => value === null ? null : this.encode(this.decode(String(value)))
        update.run(protectedValue(row.title), protectedValue(row.location), protectedValue(row.target), protectedValue(row.cover), protectedValue(row.hero), protectedValue(row.customCover), String(row.id))
      }
      this.save('protectedDataV1', true)
      this.db.exec('COMMIT')
    } catch (error) { this.db.exec('ROLLBACK'); throw error }
    this.db.exec('VACUUM')
    this.db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
  }
  close() {
    this.db.close()
  }
  private setting(key: string): unknown {
    const row = this.db.prepare('SELECT value FROM meta WHERE key=?').get(key)
    return row ? JSON.parse(this.decode(String(row.value))) : undefined
  }
  private save(key: string, value: unknown) {
    this.db
      .prepare(
        'INSERT INTO meta VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',
      )
      .run(key, this.encode(JSON.stringify(value)))
  }
  settings(): Settings {
    return {
      ...defaults,
      ...Object.fromEntries(
        Object.keys(defaults).map((k) => [
          k,
          this.setting(k) ?? defaults[k as keyof Settings],
        ]),
      ),
    }
  }
  preference(key: Preference, value: string | boolean) {
    validatePreference(key, value)
    this.save(key, value)
  }
  initializeBackground() {
    if (this.setting('backgroundDefaultsV1') === true) return false
    this.db.exec('BEGIN IMMEDIATE')
    try {
      this.save('tray', true)
      this.save('startup', true)
      this.save('backgroundDefaultsV1', true)
      this.db.exec('COMMIT')
      return true
    } catch (error) { this.db.exec('ROLLBACK'); throw error }
  }
  removeManual(id: string) {
    const result = this.db.prepare("DELETE FROM games WHERE id=? AND platform='manual'").run(id)
    if (!result.changes) throw new Error('not-manual')
  }
  directories(paths: string[]) {
    this.save('directories', paths)
  }
  wishlist(): WishlistItem[] {
    const value = this.setting('wishlistV1')
    return Array.isArray(value) ? value as WishlistItem[] : []
  }
  wishlistAdd(game: StoreGame) {
    if (!/^\d{1,12}$/.test(game.id) || !game.title || game.title.length > 200) throw new Error('invalid-store-game')
    const items = this.wishlist()
    if (items.some(item => item.game.id === game.id)) return
    if (items.length >= 25) throw new Error('wishlist-limit')
    items.push({ game, targetPrice: null, lastPrice: null, lastChecked: null, alerted: false })
    this.save('wishlistV1', items)
  }
  wishlistRemove(id: string) {
    this.save('wishlistV1', this.wishlist().filter(item => item.game.id !== id))
  }
  wishlistTarget(id: string, value: unknown) {
    if (value !== null && (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 100000 || Math.abs(value * 100 - Math.round(value * 100)) > 0.000001)) throw new Error('invalid-target-price')
    const items = this.wishlist()
    const item = items.find(entry => entry.game.id === id)
    if (!item) throw new Error('unknown-wishlist-game')
    item.targetPrice = value as number | null
    item.alerted = false
    this.save('wishlistV1', items)
  }
  wishlistPrice(id: string, price: number | null, checkedAt: number, canNotify: boolean): boolean {
    if (price !== null && (!Number.isFinite(price) || price < 0 || price > 1000000)) throw new Error('invalid-price')
    const items = this.wishlist()
    const item = items.find(entry => entry.game.id === id)
    if (!item) return false
    item.lastPrice = price
    item.lastChecked = checkedAt
    if (price !== null && item.targetPrice !== null && price > item.targetPrice) item.alerted = false
    const alert = canNotify && price !== null && item.targetPrice !== null && price <= item.targetPrice && !item.alerted
    if (alert) item.alerted = true
    this.save('wishlistV1', items)
    return alert
  }
  collections(): GameCollection[] {
    const value = this.setting('collectionsV1')
    return Array.isArray(value) ? value as GameCollection[] : []
  }
  notes(): Record<string, string> {
    const value = this.setting('notesV1')
    return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, string> : {}
  }
  setNote(id: string, input: unknown) {
    this.entry(id)
    if (typeof input !== 'string' || input.length > 2000) throw new Error('invalid-note')
    const notes = this.notes()
    if (input.trim()) {
      if (!Object.hasOwn(notes, id) && Object.keys(notes).length >= 1000) throw new Error('note-limit')
      notes[id] = input
    } else delete notes[id]
    this.save('notesV1', notes)
  }
  customGameTitles(): Record<string, string> {
    const value = this.setting('customGameTitlesV1')
    return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, string> : {}
  }
  setGameTitle(id: string, input: unknown) {
    this.entry(id)
    if (input !== null && (typeof input !== 'string' || !input.trim() || input.length > 120 || [...input].some(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127))) throw new Error('invalid-game-title')
    const titles = this.customGameTitles()
    if (input === null) delete titles[id]
    else titles[id] = (input as string).trim()
    this.save('customGameTitlesV1', titles)
  }
  collectionCreate(id: string, input: unknown) {
    if (!/^[0-9a-f-]{36}$/i.test(id) || typeof input !== 'string') throw new Error('invalid-collection')
    const name = input.trim()
    if (!name || name.length > 50 || [...name].some(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)) throw new Error('invalid-collection')
    const items = this.collections()
    if (items.length >= 30 || items.some(item => item.name.toLocaleLowerCase() === name.toLocaleLowerCase())) throw new Error('invalid-collection')
    items.push({ id, name, gameIds: [] })
    this.save('collectionsV1', items)
  }
  collectionDelete(id: string) {
    this.save('collectionsV1', this.collections().filter(item => item.id !== id))
  }
  collectionGame(id: string, gameId: string, included: boolean) {
    if (included) this.entry(gameId)
    const items = this.collections()
    const collection = items.find(item => item.id === id)
    if (!collection) throw new Error('invalid-collection')
    collection.gameIds = collection.gameIds.filter(value => value !== gameId)
    if (included) {
      if (collection.gameIds.length >= 5000) throw new Error('collection-limit')
      collection.gameIds.push(gameId)
    }
    this.save('collectionsV1', items)
  }
  get lastScan() {
    return Number(this.setting('lastScan') ?? 0)
  }
  get warnings(): string[] {
    return (this.setting('warnings') ?? []) as string[]
  }
  get transfers(): Transfer[] {
    return (this.setting('transfers') ?? []) as Transfer[]
  }
  private rows() {
    const rows = this.db
      .prepare('SELECT * FROM games ORDER BY title COLLATE NOCASE, id')
      .all() as unknown as Row[]
    return rows.map(row => this.decodeRow(row)).sort((a, b) => a.title.localeCompare(b.title))
  }
  private decodeRow(row: Row): Row {
    return { ...row, title: this.decode(row.title), location: this.decode(row.location), target: this.decode(row.target),
      cover: row.cover === null ? null : this.decode(row.cover), hero: row.hero === null ? null : this.decode(row.hero),
      customCover: row.customCover === null ? null : this.decode(row.customCover) }
  }
  entry(id: string) {
    const row = this.db
      .prepare('SELECT * FROM games WHERE id=?')
      .get(id) as unknown as Row | undefined
    if (!row) throw new Error('unknown-game')
    return { ...this.decodeRow(row), installed: !!row.installed }
  }
  manualEntries(): Entry[] {
    return this.rows()
      .filter((r) => r.platform === 'manual')
      .map((r) => ({ ...r, installed: !!r.installed }))
  }
  hiddenFromHome(): string[] {
    const value = this.setting('hiddenFromHomeV1')
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : []
  }
  setHiddenFromHome(id: string, hidden: boolean) {
    const ids = new Set(this.hiddenFromHome())
    if (hidden) ids.add(id); else ids.delete(id)
    this.save('hiddenFromHomeV1', [...ids])
  }
  games(running: Set<string>, sessions: ReadonlyMap<string, SessionState> = new Map(), steamTimes: ReadonlyMap<string, number> = new Map()): Game[] {
    const hidden = new Set(this.hiddenFromHome())
    const titles = this.customGameTitles()
    return this.rows().map((r) => {
      const art = (kind: string, file: string | null) =>
        file
          ? file.startsWith('https://cdn1.epicgames.com/') ? file : 'nexora-art://library/' +
            kind +
            '/' +
            encodeURIComponent(r.id) +
            '?v=' +
            encodeURIComponent(file.split(/[\\/]/).pop() ?? '')
          : null
      return {
        id: r.id,
        platform: r.platform,
        title: Object.hasOwn(titles, r.id) ? titles[r.id] : r.title,
        customTitle: Object.hasOwn(titles, r.id),
        location: r.location,
        size: r.size,
        installed: !!r.installed,
        lastPlayed: r.lastPlayed,
        favorite: !!r.favorite,
        hiddenFromHome: hidden.has(r.id),
        seconds: r.seconds,
        steamSeconds: r.platform === 'steam' ? steamTimes.get(r.target) ?? null : null,
        customCover: !!r.customCover,
        running: running.has(r.id),
        session: sessions.get(r.id) ?? 'idle',
        cover: art('cover', r.customCover || r.cover),
        hero: art('hero', r.customCover || r.hero || r.cover),
      }
    })
  }
  put(e: Entry) {
    this.db
      .prepare(
        'INSERT INTO games(id,platform,title,location,target,installed,size,lastPlayed,cover,hero) VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET title=excluded.title,location=excluded.location,target=excluded.target,installed=excluded.installed,size=excluded.size,lastPlayed=max(games.lastPlayed,excluded.lastPlayed),cover=excluded.cover,hero=excluded.hero',
      )
      .run(
        e.id,
        e.platform,
        this.encode(e.title),
        this.encode(e.location),
        this.encode(e.target),
        Number(e.installed),
        e.size,
        e.lastPlayed,
        e.cover === null ? null : this.encode(e.cover),
        e.hero === null ? null : this.encode(e.hero),
      )
  }
  reconcile(scans: Scan[]) {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      for (const scan of scans) {
        if (scan.complete && scan.platform !== 'manual')
          this.db
            .prepare('UPDATE games SET installed=0 WHERE platform=?')
            .run(scan.platform)
        for (const entry of scan.entries) this.put(entry)
      }
      this.save('lastScan', Date.now())
      this.save('warnings', [...new Set(scans.flatMap((s) => s.warnings))])
      this.save(
        'transfers',
        scans.flatMap((s) => s.transfers ?? []),
      )
      this.db.exec('COMMIT')
    } catch (err) {
      this.db.exec('ROLLBACK')
      throw err
    }
  }
  favorite(id: string, value: boolean) {
    this.db
      .prepare('UPDATE games SET favorite=? WHERE id=?')
      .run(Number(value), id)
  }
  setCover(id: string, file: string | null) {
    this.db.prepare('UPDATE games SET customCover=? WHERE id=?').run(file === null ? null : this.encode(file), id)
  }
  played(id: string) {
    this.db
      .prepare('UPDATE games SET lastPlayed=? WHERE id=?')
      .run(Date.now(), id)
  }
  addSeconds(id: string, seconds: number) {
    this.db
      .prepare('UPDATE games SET seconds=seconds+? WHERE id=?')
      .run(seconds, id)
  }
}
