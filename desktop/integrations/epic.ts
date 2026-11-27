import path from 'node:path'
import { readdir, stat } from 'node:fs/promises'
import { directory, localPath, smallFile, within } from '../files'
import type { Integration, Scan } from '../model'
export const epicPart = /^[a-zA-Z0-9_.-]{1,180}$/
export async function detectEpic(roots: string[]): Promise<Scan> {
  const result: Scan = {
    platform: 'epic',
    entries: [],
    complete: true,
    warnings: [],
  }
  const warn = () => {
    result.complete = false
    result.warnings = ['epic-scan']
  }
  for (const root of new Set(roots)) {
    let names: string[]
    try {
      names = await readdir(root)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') warn()
      continue
    }
    for (const file of names.filter((n) => n.toLowerCase().endsWith('.item'))) {
      try {
        const m = JSON.parse(
          (await smallFile(path.join(root, file)))
            .toString()
            .replace(/^\uFEFF/, ''),
        )
        if (
          m.bIsIncompleteInstall ||
          !m.LaunchExecutable ||
          (m.MainGameAppName && m.MainGameAppName !== m.AppName)
        )
          continue
        if (
          !localPath(m.InstallLocation) ||
          typeof m.DisplayName !== 'string' ||
          !m.DisplayName.trim() ||
          typeof m.AppName !== 'string' ||
          !epicPart.test(m.AppName)
        )
          throw new Error('manifest')
        const executable = path.resolve(m.InstallLocation, m.LaunchExecutable)
        if (
          !within(m.InstallLocation, executable) ||
          path.extname(executable).toLowerCase() !== '.exe'
        )
          throw new Error('manifest')
        const parts = [m.CatalogNamespace, m.CatalogItemId, m.AppName]
        const target = parts.every(
          (p) => typeof p === 'string' && epicPart.test(p),
        )
          ? parts.join(':')
          : m.AppName
        result.entries.push({
          id: 'epic:' + m.AppName,
          platform: 'epic',
          title: m.DisplayName.slice(0, 250),
          target,
          location: path.normalize(m.InstallLocation),
          installed:
            (await directory(m.InstallLocation)) &&
            Boolean((await stat(executable).catch(() => null))?.isFile()),
          size: Number(m.InstallSize) || 0,
          lastPlayed: 0,
          cover: null,
          hero: null,
        })
      } catch {
        warn()
      }
    }
  }
  return result
}
export const epic: Integration = {
  platform: 'epic',
  detect: (custom) =>
    detectEpic([
      path.join(
        process.env.ProgramData ?? 'C:\\ProgramData',
        'Epic',
        'EpicGamesLauncher',
        'Data',
        'Manifests',
      ),
      ...custom,
    ]),
}
