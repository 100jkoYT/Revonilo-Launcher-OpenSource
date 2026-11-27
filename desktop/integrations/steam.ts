import path from 'node:path'
import { readdir, stat } from 'node:fs/promises'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import os from 'node:os'
import { directory, hasControlCharacters, localPath, smallFile } from '../files'
import type { Entry, Integration, Scan } from '../model'
import { parseVdf } from './vdf'
const exec = promisify(execFile)
export async function steamRoots() {
  if (process.platform === 'linux') {
    const home = os.homedir()
    const data = process.env.XDG_DATA_HOME || path.join(home, '.local', 'share')
    return [...new Set([
      path.join(home, '.steam', 'steam'),
      path.join(data, 'Steam'),
      path.join(home, '.var', 'app', 'com.valvesoftware.Steam', '.local', 'share', 'Steam'),
      path.join(home, '.local', 'share', 'Steam'),
    ])]
  }
  const roots = [
    path.join(
      process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)',
      'Steam',
    ),
  ]
  for (const [key, value] of [
    ['HKCU\\Software\\Valve\\Steam', 'SteamPath'],
    ['HKLM\\SOFTWARE\\WOW6432Node\\Valve\\Steam', 'InstallPath'],
  ]) {
    try {
      const reg = path.join(
        process.env.SystemRoot ?? 'C:\\Windows',
        'System32',
        'reg.exe',
      )
      const { stdout } = await exec(reg, ['query', key, '/v', value], {
        windowsHide: true,
        timeout: 2500,
      })
      const dir = stdout.match(/REG_SZ\s+([^\r\n]+)/i)?.[1].trim()
      if (localPath(dir)) roots.unshift(path.normalize(dir))
    } catch {
      /* Steam can be installed without either registry entry. */
    }
  }
  return [...new Set(roots.map((root) => path.normalize(root)))]
}
export async function artwork(caches: string[], id: string) {
  for (const cache of caches) {
    const dir = path.join(cache, id)
    const candidates = [
      'library_hero.jpg',
      'library_header.jpg',
      'header.jpg',
      'library_600x900.jpg',
    ]
    const children = await readdir(dir, { withFileTypes: true }).catch(() => [])
    const hashed = children
      .filter((item) => item.isDirectory() && /^[a-f\d]{40}$/i.test(item.name))
      .slice(0, 32)
    const groups = await Promise.all(
      hashed.map(async (item) => {
        const folder = path.join(dir, item.name)
        const files = await readdir(folder, { withFileTypes: true }).catch(
          () => [],
        )
        return files
          .filter((f) => f.isFile() && candidates.includes(f.name))
          .map((f) => [f.name, path.join(folder, f.name)] as const)
      }),
    )
    const available = new Map(groups.flat())
    for (const item of children)
      if (item.isFile() && candidates.includes(item.name))
        available.set(item.name, path.join(dir, item.name))
    if (!available.size) {
      for (const name of candidates) {
        const oldPath = path.join(cache, id + '_' + name)
        if ((await stat(oldPath).catch(() => null))?.isFile())
          available.set(name, oldPath)
      }
    }
    const hero = available.get('library_hero.jpg')
    const cover =
      available.get('library_header.jpg') ??
      available.get('header.jpg') ??
      hero ??
      available.get('library_600x900.jpg')
    if (cover) return { cover, hero: hero ?? cover }
  }
  return { cover: null, hero: null }
}
export async function detectSteam(
  roots: string[],
  custom: string[] = [],
): Promise<Scan> {
  const result: Scan = {
    platform: 'steam',
    entries: [],
    complete: true,
    warnings: [],
  }
  const libraries = new Set<string>()
  const caches = roots.map((root) =>
    path.join(root, 'appcache', 'librarycache'),
  )
  const warn = () => {
    result.complete = false
    result.warnings = ['steam-scan']
  }
  for (const root of [...roots, ...custom]) {
    const apps =
      path.basename(root).toLowerCase() === 'steamapps'
        ? root
        : path.join(root, 'steamapps')
    libraries.add(apps)
    try {
      const folders = parseVdf(
        (await smallFile(path.join(apps, 'libraryfolders.vdf'))).toString(),
      ).libraryfolders
      if (typeof folders === 'object')
        for (const [key, entry] of Object.entries(folders)) {
          const location = typeof entry === 'string' ? entry : entry.path
          if (/^\d+$/.test(key) && localPath(location))
            libraries.add(path.join(location, 'steamapps'))
        }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') warn()
    }
  }
  const entries = new Map<string, Entry>()
  const transfers = new Map<string, NonNullable<Scan['transfers']>[number]>()
  for (const apps of libraries) {
    let names: string[]
    try {
      names = await readdir(apps)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') warn()
      continue
    }
    for (const file of names.filter((n) => /^appmanifest_\d+\.acf$/i.test(n))) {
      try {
        const app = parseVdf(
          (await smallFile(path.join(apps, file))).toString(),
        ).appstate
        if (!app || typeof app === 'string') throw new Error('manifest')
        const { appid, name, installdir } = app
        if (
          typeof appid !== 'string' ||
          file.toLowerCase() !== 'appmanifest_' + appid + '.acf' ||
          typeof name !== 'string' ||
          !name.trim() ||
          typeof installdir !== 'string' ||
          /[\\/:]/.test(installdir) ||
          hasControlCharacters(installdir) ||
          ['.', '..', ''].includes(installdir)
        )
          throw new Error('manifest')
        if (appid === '228980') continue
        const location = path.join(apps, 'common', installdir)
        const flags = Number(app.stateflags)
        const installed = Boolean(flags & 4) && (await directory(location))
        const game: Entry = {
          id: 'steam:' + appid,
          platform: 'steam',
          title: name.slice(0, 250),
          target: appid,
          location,
          installed,
          size: Number(app.sizeondisk) || 0,
          lastPlayed: (Number(app.lastplayed) || 0) * 1000,
          ...(await artwork(caches, appid)),
        }
        const state =
          flags & 512
            ? 'paused'
            : flags & 2097152
              ? 'staging'
              : flags & 1048576
                ? 'downloading'
                : null
        if (state) {
          const number = (value: unknown) => {
            const n = Number(value)
            return Number.isSafeInteger(n) && n >= 0 ? n : 0
          }
          transfers.set(game.id, {
            id: game.id,
            title: game.title,
            state,
            completed: number(
              state === 'staging' ? app.bytesstaged : app.bytesdownloaded,
            ),
            total: number(
              state === 'staging' ? app.bytestostage : app.bytestodownload,
            ),
          })
        }
        if (!entries.get(game.id)?.installed) entries.set(game.id, game)
      } catch {
        warn()
      }
    }
  }
  result.entries = [...entries.values()]
  result.transfers = [...transfers.values()]
  return result
}
export const steam: Integration = {
  platform: 'steam',
  detect: async (custom) => detectSteam(await steamRoots(), custom),
}
