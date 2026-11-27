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
