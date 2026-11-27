import { createHash } from 'node:crypto'
import path from 'node:path'
import { checkedExe } from '../files'
import type { Entry } from '../model'
export async function manualGame(input: string): Promise<Entry> {
  const target = await checkedExe(input)
  const name = path.basename(target, path.extname(target))
  return {
    id:
      'manual:' +
      createHash('sha256').update(process.platform === 'win32' ? target.toLowerCase() : target).digest('hex'),
    platform: 'manual',
    title: name,
    target,
    location: path.dirname(target),
    installed: true,
    size: 0,
    lastPlayed: 0,
    cover: null,
    hero: null,
  }
}
export async function refreshManual(entries: Entry[]) {
  return Promise.all(
    entries.map(async (e) => ({
      ...e,
      installed: await checkedExe(e.target).then(
        () => true,
        () => false,
      ),
    })),
  )
}
