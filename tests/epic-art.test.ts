import { test } from 'node:test'
import assert from 'node:assert/strict'
import { epicLibrary } from '../desktop/integrations/epic-library'
import { Library } from '../desktop/database'

test('Epic artwork is selected from the trusted image host and survives library reconciliation', () => {
  const id = 'a'.repeat(32)
  const catalog = Buffer.from(JSON.stringify([{
    id, namespace: 'namespace', title: 'Example', categories: [{ path: 'games' }],
    releaseInfo: [{ appId: 'Example', platform: ['Windows'] }],
    keyImages: [
      { type: 'DieselGameBox', url: 'https://cdn1.epicgames.com/example.jpg' },
      { type: 'DieselGameBoxTall', url: 'https://example.com/unsafe.jpg' },
    ],
  }])).toString('base64')
  const owned = Buffer.from('\0' + id + '\0')
  const entries = epicLibrary(Buffer.from(catalog), owned)
  assert.equal(entries[0].cover, 'https://cdn1.epicgames.com/example.jpg')
  const db = new Library(':memory:')
  try {
    db.reconcile([{ platform: 'epic', entries, complete: true, warnings: [] }])
    assert.equal(db.games(new Set())[0].cover, entries[0].cover)
    db.setCover(entries[0].id, 'C:/user-cover.jpg')
    db.reconcile([{ platform: 'epic', entries, complete: true, warnings: [] }])
    assert.match(db.games(new Set())[0].cover!, /^nexora-art:/)
    db.setCover(entries[0].id, null)
    assert.equal(db.games(new Set())[0].cover, entries[0].cover)
  } finally { db.close() }
})
