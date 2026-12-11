import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { Library, validatePreference } from '../desktop/database'
import type { Entry, Scan } from '../desktop/model'
const game: Entry = {
  id: 'steam:42',
  title: 'Example',
  platform: 'steam',
  location: 'C:/Games/Example',
  target: '42',
  installed: true,
  size: 100,
  cover: null,
  hero: null,
  lastPlayed: 1000,
}
const scan = (entries: Entry[], complete = true): Scan => ({
  platform: 'steam',
  entries,
  complete,
  warnings: complete ? [] : ['steam-scan'],
})
test('refresh preserves favorites, art, recency and tracked time across restarts', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'nexora-db-'))
  const file = path.join(dir, 'library.sqlite')
  const db = new Library(file)
  t.after(() => rm(dir, { recursive: true, force: true }))
  try {
    db.reconcile([scan([game, game])])
    db.favorite(game.id, true)
    db.played(game.id)
    db.addSeconds(game.id, 67)
    db.setCover(game.id, 'my-cover.jpg')
    db.preference('language', 'sl')
    db.directories(['C:/SteamLibrary'])
    db.reconcile([scan([{ ...game, title: 'Renamed' }])])
  } finally {
    db.close()
  }
  const reopened = new Library(file)
  try {
    const snapshot = reopened.games(new Set())
    assert.equal(snapshot.length, 1)
    assert.equal(snapshot[0].title, 'Renamed')
    assert.equal(snapshot[0].favorite, true)
    assert.ok(snapshot[0].lastPlayed > 1000)
    assert.equal(snapshot[0].seconds, 67)
    assert.match(snapshot[0].cover!, /^nexora-art:/)
    assert.equal(reopened.entry(game.id).customCover, 'my-cover.jpg')
    assert.equal(reopened.settings().language, 'sl')
    assert.deepEqual(reopened.settings().directories, ['C:/SteamLibrary'])
    assert.ok(reopened.lastScan)
  } finally {
    reopened.close()
  }
})
test('partial scans keep prior installs and complete scans mark disappeared games unavailable', () => {
  const db = new Library(':memory:')
  try {
    db.reconcile([scan([game])])
    db.reconcile([scan([], false)])
    assert.equal(db.entry(game.id).installed, true)
    assert.deepEqual(db.warnings, ['steam-scan'])
    db.reconcile([scan([])])
    assert.equal(db.entry(game.id).installed, false)
    assert.deepEqual(db.warnings, [])
  } finally {
    db.close()
  }
})
test('scan failures roll back every provider update', () => {
  const db = new Library(':memory:')
  try {
    db.put(game)
    assert.throws(() =>
      db.reconcile([
        scan([
          { ...game, title: 'Should roll back' },
          { ...game, id: 'broken', title: null as unknown as string },
        ]),
      ]),
    )
    assert.equal(db.entry(game.id).title, game.title)
    assert.equal(db.lastScan, 0)
  } finally {
    db.close()
  }
})
test('preferences reject unknown keys, incorrect types and malformed colors', () => {
  for (const [key, val] of [
    ['__proto__', 'x'],
    ['directories', []],
    ['startup', 'true'],
    ['language', 'xx'],
    ['accent', 'red'],
  ])
    assert.throws(() => validatePreference(key, val))
  validatePreference('accent', '#abcdef')
  validatePreference('startup', true)
})
test('background defaults are applied once and manual removal preserves platform games', () => {
  const db = new Library(':memory:')
  try {
    db.preference('tray', false)
    assert.equal(db.initializeBackground(), true)
    assert.equal(db.settings().tray, true)
    db.preference('tray', false)
    assert.equal(db.initializeBackground(), false)
    assert.equal(db.settings().tray, false)
    db.put(game)
    db.put({ ...game, id: 'manual:one', platform: 'manual' })
    assert.throws(() => db.removeManual(game.id))
    db.removeManual('manual:one')
    assert.throws(() => db.entry('manual:one'))
    assert.equal(db.entry(game.id).title, game.title)
  } finally { db.close() }
})
test('protecting an existing database preserves data and encrypts private text', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'nexora-protected-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const file = path.join(dir, 'library.sqlite')
  const original = new Library(file)
  original.put(game)
  original.favorite(game.id, true)
  original.preference('language', 'sl')
  original.close()
  const codec = {
    encrypt: (value: string) => 'protected:' + Buffer.from(value).toString('base64'),
    decrypt: (value: string) => value.startsWith('protected:') ? Buffer.from(value.slice(10), 'base64').toString() : value,
  }
  const secure = new Library(file, codec)
  assert.equal(secure.entry(game.id).title, game.title)
  assert.equal(secure.games(new Set())[0].favorite, true)
  assert.equal(secure.settings().language, 'sl')
  secure.close()
  const { readFile } = await import('node:fs/promises')
  const bytes = await readFile(file)
  assert.equal(bytes.includes(Buffer.from('C:/Games/Example')), false)
  const reopened = new Library(file, codec)
  assert.equal(reopened.entry(game.id).location, game.location)
  reopened.close()
})

test('wishlist and collections persist securely without losing library metadata', async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'revonilo-lists-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const file = path.join(dir, 'library.sqlite')
  const codec = {
    encrypt: (value: string) => 'protected:' + Buffer.from(value).toString('base64'),
    decrypt: (value: string) => value.startsWith('protected:') ? Buffer.from(value.slice(10), 'base64').toString() : value,
  }
  const id = '12345678-1234-1234-1234-123456789012'
  const storeGame = { id: '36', title: 'Private wishlist title', steamId: '620', image: null }
  const db = new Library(file, codec)
  db.put(game)
  db.favorite(game.id, true)
  db.wishlistAdd(storeGame)
  db.wishlistAdd(storeGame)
  assert.equal(db.wishlist().length, 1)
  assert.throws(() => db.wishlistTarget('36', -1))
  assert.throws(() => db.wishlistTarget('36', 1.234))
  db.wishlistTarget('36', 10)
  assert.equal(db.wishlistPrice('36', 9, 100, false), false)
  assert.equal(db.wishlistPrice('36', 9, 200, true), true)
  assert.equal(db.wishlistPrice('36', 8, 300, true), false)
  db.wishlistPrice('36', 11, 400, true)
  assert.equal(db.wishlistPrice('36', 10, 500, true), true)
  db.collectionCreate(id, 'Weekend games')
  assert.throws(() => db.collectionCreate('abcdefab-cdef-abcd-efab-cdefabcdefab', 'weekend games'))
  assert.throws(() => db.collectionGame(id, 'unknown', true))
  db.collectionGame(id, game.id, true)
  db.collectionGame(id, game.id, true)
  assert.deepEqual(db.collections()[0].gameIds, [game.id])
  db.setNote(game.id, 'Private reminder')
  assert.throws(() => db.setNote(game.id, 'x'.repeat(2001)))
  assert.throws(() => db.setNote('unknown', 'text'))
  db.close()
  const { readFile } = await import('node:fs/promises')
  const bytes = await readFile(file)
  assert.equal(bytes.includes(Buffer.from('Private wishlist title')), false)
  assert.equal(bytes.includes(Buffer.from('Weekend games')), false)
  assert.equal(bytes.includes(Buffer.from('Private reminder')), false)
  const reopened = new Library(file, codec)
  assert.equal(reopened.wishlist()[0].targetPrice, 10)
  assert.equal(reopened.wishlist()[0].lastPrice, 10)
  assert.equal(reopened.wishlist()[0].lastChecked, 500)
  assert.equal(reopened.collections()[0].name, 'Weekend games')
  assert.equal(reopened.games(new Set())[0].favorite, true)
  assert.equal(reopened.notes()[game.id], 'Private reminder')
  reopened.setNote(game.id, '')
  assert.equal(reopened.notes()[game.id], undefined)
  reopened.collectionGame(id, game.id, false)
  assert.deepEqual(reopened.collections()[0].gameIds, [])
  reopened.collectionDelete(id)
  reopened.wishlistRemove('36')
  assert.deepEqual(reopened.collections(), [])
  assert.deepEqual(reopened.wishlist(), [])
  reopened.close()
})

test('home visibility survives rescans and can be restored without removing the game', () => {
  const db = new Library(':memory:')
  try {
    db.reconcile([scan([game])])
    db.setHiddenFromHome(game.id, true)
    db.reconcile([scan([game])])
    assert.equal(db.games(new Set())[0].hiddenFromHome, true)
    assert.equal(db.entry(game.id).installed, true)
    db.setHiddenFromHome(game.id, false)
    assert.equal(db.games(new Set())[0].hiddenFromHome, false)
  } finally { db.close() }
})

test('custom game names survive refresh and restart and restore the latest platform title', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'revonilo-title-'))
  const file = path.join(dir, 'library.sqlite')
  t.after(() => rm(dir, { recursive: true, force: true }))
  const db = new Library(file)
  db.reconcile([scan([game])])
  assert.throws(() => db.setGameTitle(game.id, '   '))
  assert.throws(() => db.setGameTitle(game.id, 'bad\nname'))
  assert.throws(() => db.setGameTitle('unknown', 'Name'))
  db.setGameTitle(game.id, '  My game  ')
  db.reconcile([scan([{ ...game, title: 'Updated platform title' }])])
  assert.equal(db.games(new Set())[0].title, 'My game')
  assert.equal(db.entry(game.id).title, 'Updated platform title')
  db.close()
  const reopened = new Library(file)
  try {
    assert.equal(reopened.games(new Set())[0].title, 'My game')
    assert.equal(reopened.games(new Set())[0].customTitle, true)
    reopened.setGameTitle(game.id, null)
    assert.equal(reopened.games(new Set())[0].title, 'Updated platform title')
    assert.equal(reopened.games(new Set())[0].customTitle, false)
  } finally { reopened.close() }
})
