import path from 'node:path'
import { smallFile } from '../files'
import { parseVdf, type Vdf } from './vdf'
import type { Achievement, AchievementData } from '../../shared/contracts'

const object = (value: string | Vdf | undefined): Vdf =>
  value && typeof value === 'object' ? value : {}

export async function steamAccountDirectory(root: string) {
  const users = object(parseVdf((await smallFile(path.join(root, 'config/loginusers.vdf'))).toString()).users)
  const recent = Object.entries(users).filter(([id]) => /^\d{17}$/.test(id)).sort((a, b) =>
    Number(object(b[1]).mostrecent === '1') - Number(object(a[1]).mostrecent === '1') ||
    Number(object(b[1]).timestamp || 0) - Number(object(a[1]).timestamp || 0),
  )[0]
  return recent ? path.join(root, 'userdata', String(BigInt(recent[0]) & 0xffffffffn), 'config') : null
}

export async function steamPlaytimes(root: string) {
  const config = await steamAccountDirectory(root)
  if (!config) return new Map<string, number>()
  const tree = parseVdf((await smallFile(path.join(config, 'localconfig.vdf'), 16 << 20)).toString())
  const apps = object(object(object(object(object(tree.userlocalconfigstore).software).valve).steam).apps)
  const result = new Map<string, number>()
  for (const [id, data] of Object.entries(apps)) {
    const minutes = Number(object(data).playtime)
    if (/^\d+$/.test(id) && Number.isSafeInteger(minutes) && minutes >= 0 && minutes <= 100000000) result.set(id, minutes * 60)
  }
  return result
}

export function parseAchievements(input: unknown): AchievementData | null {
  if (!Array.isArray(input)) return null
  const data = input.find(entry => Array.isArray(entry) && entry[0] === 'achievements')?.[1]?.data
  if (!data || !Number.isSafeInteger(data.nTotal) || !Number.isSafeInteger(data.nAchieved) || data.nTotal < 0 || data.nAchieved < 0 || data.nAchieved > data.nTotal || data.nTotal > 100000) return null
  const items = new Map<string, Achievement>()
  for (const list of [data.vecHighlight, data.vecUnachieved, data.vecAchievedHidden]) {
    if (!Array.isArray(list)) continue
    for (const item of list.slice(0, 10000)) {
      if (!item || typeof item.strID !== 'string' || typeof item.strName !== 'string') continue
      const percentage = typeof item.flAchieved === 'number' || (typeof item.flAchieved === 'string' && item.flAchieved.trim() !== '')
        ? Number(item.flAchieved) : NaN
      items.set(item.strID, {
        id: item.strID.slice(0, 256), name: item.strName.slice(0, 256),
        description: typeof item.strDescription === 'string' ? item.strDescription.slice(0, 1000) : '',
        unlocked: item.bAchieved === true,
        percent: Number.isFinite(percentage) && percentage >= 0 && percentage <= 100 ? percentage : null,
      })
    }
  }
  return { unlocked: data.nAchieved, total: data.nTotal, items: [...items.values()] }
}

export async function steamAchievements(root: string, id: string) {
  if (!/^\d{1,16}$/.test(id)) throw new Error('invalid-target')
  const config = await steamAccountDirectory(root)
  if (!config) return null
  try { return parseAchievements(JSON.parse((await smallFile(path.join(config, 'librarycache', id + '.json'), 8 << 20)).toString())) }
  catch { return null }
}
