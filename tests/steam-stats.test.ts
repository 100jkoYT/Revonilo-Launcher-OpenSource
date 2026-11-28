import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseAchievements } from '../desktop/integrations/steam-stats'

test('Steam cached achievements retain progress and deduplicate achievement details', () => {
  const item = { strID: 'one', strName: 'First', strDescription: 'Earned it', bAchieved: true, flAchieved: 12.5 }
  const result = parseAchievements([['achievements', { data: { nTotal: 4, nAchieved: 1, vecHighlight: [item], vecUnachieved: [item], vecAchievedHidden: [] } }]])
  assert.equal(result?.total, 4)
  assert.equal(result?.unlocked, 1)
  assert.equal(result?.items.length, 1)
  assert.equal(result?.items[0].percent, 12.5)
  assert.equal(parseAchievements([['achievements', { data: { nTotal: 1, nAchieved: 2 } }]]), null)
})

test('missing achievement percentages are not reported as zero', () => {
  const items = [null, undefined, '', '12.5', 0].map((value, index) => ({ strID: String(index), strName: `Item ${index}`, flAchieved: value }))
  const result = parseAchievements([['achievements', { data: { nTotal: 5, nAchieved: 0, vecHighlight: items } }]])
  assert.deepEqual(result?.items.map(item => item.percent), [null, null, null, 12.5, 0])
})
