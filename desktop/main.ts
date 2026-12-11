import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  Notification,
  protocol,
  session,
  safeStorage,
  shell,
  Tray,
} from 'electron'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { mkdir, realpath, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import { performance } from 'node:perf_hooks'
import { existsSync, readFileSync } from 'node:fs'
import { windows } from './windows'
import { Library, validatePreference } from './database'
import { checkedExe, directory, localPath, smallFile, within } from './files'
import { steam, steamRoots, artwork } from './integrations/steam'
import { cachedSteam } from './integrations/steam-library'
import { steamAchievements, steamPlaytimes } from './integrations/steam-stats'
import { epic } from './integrations/epic'
import { cachedEpic } from './integrations/epic-library'
import { detectWindowsStores, storeTarget } from './integrations/windows-stores'
import { manualGame, refreshManual } from './integrations/manual'
import { protocolFor } from './launch-target'
import { closeGameProcess, findGameProcesses, type GameProcess } from './game-process'
import { linuxAutostartEnabled, setLinuxAutostart } from './linux-autostart'
import { featuredStoreDeals, searchStore, storeOffers, storeOfferTarget, validStoreGameId } from './integrations/store'
import type { Snapshot, UpdateStatus } from '../shared/contracts'

const dev = !app.isPackaged && process.env.NEXORA_DEV === '1'
const documentURL = dev
  ? 'http://127.0.0.1:5173/'
  : pathToFileURL(path.join(__dirname, '../../dist/index.html')).href
const icon = path.join(__dirname, '../../build/icon.png')
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'nexora-art',
    privileges: { standard: true, secure: true, supportFetchAPI: true },
  },
])
// Keep the legacy app name for the existing user-data path and secure-storage identity.
app.setName('Nexora Hub')
let win: BrowserWindow | null = null
let tray: Tray | null = null
let library: Library
let scan: Promise<void> | null = null
let periodic: ReturnType<typeof setInterval> | undefined
let quitting = false
let updateStatus: UpdateStatus = 'unconfigured'
let updateEnabled = false
let updateCheck: Promise<void> | null = null
let autoUpdater: (typeof import('electron-updater', { with: { 'resolution-mode': 'import' } }))['autoUpdater']
let steamTimes = new Map<string, number>()
const running = new Map<string, number>()
const launching = new Set<string>()
const children = new Map<string, import('node:child_process').ChildProcess>()
const platformProcesses = new Map<string, GameProcess>()
const watching = new Set<string>()
const storeComparisons = new Map<string, Awaited<ReturnType<typeof storeOffers>>>()
let wishlistCheck: Promise<{ checked: number; failed: number }> | null = null
let wishlistStart: ReturnType<typeof setTimeout> | undefined
let wishlistInterval: ReturnType<typeof setInterval> | undefined
const notify = () => {
  if (win && !win.isDestroyed()) win.webContents.send('library:changed')
}
function refreshWishlist() {
  if (wishlistCheck) return wishlistCheck
  wishlistCheck = (async () => {
    let checked = 0
    let failed = 0
    const items = library.wishlist()
    for (let index = 0; index < items.length && !quitting; index++) {
      if (index > 0) await new Promise(resolve => setTimeout(resolve, 2000))
      if (quitting) break
      try {
        const comparison = await storeOffers(items[index].game.id)
        if (quitting) break
        const current = comparison.offers[0]?.price ?? null
        const alert = library.wishlistPrice(comparison.game.id, current, comparison.fetchedAt, Notification.isSupported())
        if (alert && current !== null) {
          const message = new Notification({ title: 'Revonilo Launcher', body: locale(`${comparison.game.title} is now $${current.toFixed(2)} and has reached your target price.`, `${comparison.game.title} stane ${current.toFixed(2)} USD in je dosegla tvojo ciljno ceno.`) })
          message.on('click', show)
          message.show()
        }
        checked++
        notify()
      } catch (error) { report(error); failed++ }
    }
    return { checked, failed }
  })().finally(() => { wishlistCheck = null })
  return wishlistCheck
}
function checkUpdate() {
  if (!updateEnabled || updateStatus === 'ready') return Promise.resolve()
  if (updateCheck) return updateCheck
  updateStatus = 'checking'
  notify()
  updateCheck = autoUpdater.checkForUpdates().then(() => {}).catch((error) => {
    report(error)
    updateStatus = 'error'
    notify()
  }).finally(() => { updateCheck = null })
  return updateCheck
}
function configureUpdates() {
  const config = path.join(process.resourcesPath, 'app-update.yml')
  if (!app.isPackaged || !existsSync(config) || (process.platform === 'linux' && !process.env.APPIMAGE)) return
  // Every update manifest must be signed by the embedded Ed25519 key.
  autoUpdater.updateManifestPublicKey = readFileSync(path.join(__dirname, '../../build/update-public-key.pem'), 'utf8')
  updateEnabled = true
  autoUpdater.autoDownload = true
  autoUpdater.autoInstallEvent = 'manual'
  autoUpdater.allowPrerelease = false
  autoUpdater.channel = 'latest'
  autoUpdater.crossOriginHeaders = () => []
  autoUpdater.on('update-not-available', () => { updateStatus = 'current'; notify() })
  autoUpdater.on('update-available', () => { updateStatus = 'downloading'; notify() })
  autoUpdater.on('update-downloaded', () => { updateStatus = 'ready'; notify() })
  autoUpdater.on('error', (error) => { report(error); updateStatus = 'error'; notify() })
  void checkUpdate()
  const timer = setInterval(() => void checkUpdate(), 6 * 60 * 60 * 1000)
  timer.unref()
}
const locale = (en: string, sl: string) =>
  library.settings().language === 'sl' ? sl : en
const loginOptions = () => ({
  path: process.execPath,
  args: app.isPackaged ? [] : [app.getAppPath()],
})
function show() {
  if (!win) return
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
}
function updateTray() {
  if (!library.settings().tray) {
    tray?.destroy()
    tray = null
    return
  }
  tray ??= new Tray(icon)
  tray.setToolTip('Revonilo Launcher')
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: locale('Open Revonilo Launcher', 'Odpri Revonilo Launcher'), click: show },
      { label: locale('Quit', 'Izhod'), click: () => app.quit() },
    ]),
  )
  tray.removeAllListeners('double-click')
  tray.on('double-click', show)
  tray.removeAllListeners('click')
  if (process.platform === 'linux') tray.on('click', show)
}
function refresh() {
  if (scan) return scan
  scan = (async () => {
    const dirs = library.settings().directories
    const scans = await Promise.all((process.platform === 'linux' ? [steam] : [steam, epic]).map((p) => p.detect(dirs)))
    const roots = await steamRoots()
    for (const root of roots) {
      try { const times = await steamPlaytimes(root); if (times.size) { steamTimes = times; break } } catch { /* Steam may not have a local user cache. */ }
    }
    const caches = roots.map(root => path.join(root, 'appcache', 'librarycache'))
    const history = (await Promise.all(roots.map(root =>
      cachedSteam(root, [], id => artwork(caches, id)).catch(() => []),
    ))).flat()
    const steamInstalled = new Set(scans[0].entries.map(entry => entry.id))
    scans[0].entries.push(...history.filter(entry => !steamInstalled.has(entry.id)))
    if (scans[1]) {
      const epicCache = await cachedEpic().catch(() => [])
      const epicArtwork = new Map(epicCache.map(entry => [entry.id, entry]))
      for (const entry of scans[1].entries) {
        const cached = epicArtwork.get(entry.id)
        if (cached) { entry.cover = cached.cover; entry.hero = cached.hero }
      }
      const installed = new Set(scans[1].entries.map((entry) => entry.id))
      scans[1].entries.push(...epicCache.filter((entry) => !installed.has(entry.id)))
    }
    const windowsStores = process.platform === 'win32' ? await detectWindowsStores(dirs) : []
    const manual = await refreshManual(library.manualEntries())
    library.reconcile([
      ...scans,
      ...windowsStores,
      { platform: 'manual', complete: true, entries: manual, warnings: [] },
    ])
  })().finally(() => {
    scan = null
    notify()
  })
  notify()
  return scan
}
function schedule() {
  clearInterval(periodic)
  if (library.settings().refresh === 'periodic')
    periodic = setInterval(() => {
      void refresh().catch(report)
    }, 15 * 60_000)
}
function report(error: unknown) {
  console.error(
    'Revonilo Launcher:',
    error instanceof Error ? error.message : 'operation failed',
  )
}
function checkpoint(id: string) {
  const start = running.get(id)
  if (start === undefined) return
  const seconds = Math.floor((performance.now() - start) / 1000)
  if (seconds > 0) {
    library.addSeconds(id, seconds)
    running.set(id, start + seconds * 1000)
  }
}
async function launch(id: string) {
  if (launching.has(id) || running.has(id) || watching.has(id)) throw new Error('already-running')
  launching.add(id)
  notify()
  try {
    const e = library.entry(id)
    if (!e.installed || !(await directory(e.location)))
      throw new Error('missing-game')
    if (e.platform === 'manual') {
      const exe = await checkedExe(e.target)
      const child = spawn(exe, [], {
        cwd: path.dirname(exe),
        shell: false,
        detached: true,
        stdio: 'ignore',
      })
      await new Promise<void>((resolve, reject) => {
        child.once('spawn', resolve)
        child.once('error', reject)
      })
      running.set(id, performance.now())
      children.set(id, child)
      child.once('exit', () => {
        if (quitting) return
        checkpoint(id)
        running.delete(id)
        children.delete(id)
        notify()
      })
      child.unref()
    } else if (e.platform === 'xbox') {
      if (!storeTarget('xbox', e.target)) throw new Error('invalid-target')
      spawn(path.join(windows, 'explorer.exe'), ['shell:AppsFolder\\' + e.target], { windowsHide: true, detached: true, stdio: 'ignore' }).unref()
    } else await shell.openExternal(protocolFor(e))
    if (e.platform !== 'manual') void watchPlatformGame(id, e.location)
    library.played(id)
    notify()
  } finally {
    launching.delete(id)
    notify()
  }
}
async function watchPlatformGame(id: string, location: string) {
  if (watching.has(id)) return
  watching.add(id)
  let found = false
  try {
    for (let attempt = 0; !quitting && (found || attempt < 30); attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 2000))
      let processes: GameProcess[]
      try { processes = await findGameProcesses(location) } catch (error) { report(error); break }
      const process = processes[0]
      if (process) {
        found = true
        platformProcesses.set(id, process)
        if (library.entry(id).platform === 'epic' && !running.has(id)) running.set(id, performance.now())
        notify()
      } else if (found) break
    }
  } finally {
    if (!quitting && running.has(id)) { checkpoint(id); running.delete(id) }
    watching.delete(id)
    platformProcesses.delete(id)
    notify()
  }
}
function registerIPC() {
  const handle = (name: string, fn: (...args: unknown[]) => unknown) =>
    ipcMain.handle(name, (event, ...args) => {
      if (
        !win ||
        event.sender !== win.webContents ||
        !event.senderFrame ||
        event.senderFrame !== win.webContents.mainFrame ||
        event.senderFrame.url.split('#')[0] !== documentURL
      )
        throw new Error('unauthorized')
      return fn(...args)
    })
  const idOf = (value: unknown) => {
    if (typeof value !== 'string' || value.length > 200)
      throw new Error('unknown-game')
    return library.entry(value).id
  }
  handle('library:snapshot', (): Snapshot => ({
    version: app.getVersion(),
    os: process.platform === 'linux' ? 'linux' : 'windows',
    games: library.games(new Set([...running.keys(), ...platformProcesses.keys()]), new Map([...new Set([...launching, ...watching])].filter(id => !running.has(id) && !platformProcesses.has(id)).map(id => [id, 'starting' as const])), steamTimes),
    settings: library.settings(),
    lastScan: library.lastScan,
    warnings: library.warnings,
    transfers: library.transfers,
    scanning: Boolean(scan),
    update: updateStatus,
    totalSeconds: library.games(new Set(), new Map(), steamTimes).reduce((sum, game) => sum + (game.platform === 'steam' ? game.steamSeconds ?? 0 : ['manual', 'epic'].includes(game.platform) ? game.seconds : 0), 0),
    wishlist: library.wishlist(),
    collections: library.collections(),
    notes: library.notes(),
  }))
  handle('library:refresh', refresh)
  handle('store:search', searchStore)
  handle('store:featured', featuredStoreDeals)
  handle('store:offers', async (value) => {
    const result = await storeOffers(value)
    if (storeComparisons.size >= 20) storeComparisons.clear()
    storeComparisons.set(result.game.id, result)
    return result
  })
  handle('store:open', async (gameId, offerId) => {
    const comparison = storeComparisons.get(validStoreGameId(gameId))
    if (!comparison) throw new Error('invalid-store-offer')
    await shell.openExternal(storeOfferTarget(comparison, offerId))
  })
  handle('wishlist:add', value => {
    const comparison = storeComparisons.get(validStoreGameId(value))
    if (!comparison || Date.now() - comparison.fetchedAt > 30 * 60 * 1000) throw new Error('invalid-store-game')
    library.wishlistAdd(comparison.game)
    library.wishlistPrice(comparison.game.id, comparison.offers[0]?.price ?? null, comparison.fetchedAt, false)
    notify()
  })
  handle('wishlist:remove', value => { library.wishlistRemove(validStoreGameId(value)); notify() })
  handle('wishlist:target', (value, target) => { library.wishlistTarget(validStoreGameId(value), target); notify() })
  handle('wishlist:refresh', refreshWishlist)
  const collectionId = (value: unknown) => {
    if (typeof value !== 'string' || !/^[0-9a-f-]{36}$/i.test(value)) throw new Error('invalid-collection')
    return value
  }
  handle('collection:create', value => { library.collectionCreate(randomUUID(), value); notify() })
  handle('collection:delete', value => { library.collectionDelete(collectionId(value)); notify() })
  handle('collection:game', (value, game, included) => {
    if (typeof included !== 'boolean') throw new Error('invalid-collection')
    if (typeof game !== 'string' || game.length > 200) throw new Error('unknown-game')
    library.collectionGame(collectionId(value), included ? idOf(game) : game, included)
    notify()
  })
  handle('update:check', checkUpdate)
  handle('update:install', () => {
    if (updateStatus !== 'ready') throw new Error('update-not-ready')
    quitting = true
    autoUpdater.quitAndInstall()
  })
  handle('game:import', async () => {
    const pick = await dialog.showOpenDialog(win!, {
      title: locale(
        'Select a game executable',
        'Izberite izvršljivo datoteko igre',
      ),
      properties: ['openFile'],
      ...(process.platform === 'win32' ? { filters: [{ name: 'Windows', extensions: ['exe'] }] } : {}),
    })
    if (pick.canceled) return null
    if (scan) await scan
    const entry = await manualGame(pick.filePaths[0])
    const known = library
      .games(new Set())
      .find(
        (g) =>
          g.installed &&
          g.platform !== 'manual' &&
          within(g.location, entry.target),
      )
    if (known) return known.id
    library.put(entry)
    notify()
    return entry.id
  })
  handle('game:favorite', (id, val) => {
    if (typeof val !== 'boolean') throw new Error('invalid-setting')
    library.favorite(idOf(id), val)
    notify()
  })
  handle('game:home-visibility', (value, hidden) => {
    if (typeof hidden !== 'boolean') throw new Error('invalid-setting')
    library.setHiddenFromHome(idOf(value), hidden)
    notify()
  })
  handle('game:uninstall', async (value) => {
    const id = idOf(value)
    const game = library.entry(id)
    if (!game.installed || game.platform !== 'steam' || !/^\d{1,12}$/.test(game.target)) throw new Error('uninstall-unavailable')
    if (running.has(id) || watching.has(id) || launching.has(id) || platformProcesses.has(id)) throw new Error('already-running')
    await shell.openExternal('steam://uninstall/' + game.target)
  })
  handle('game:title', (id, value) => { library.setGameTitle(idOf(id), value); notify() })
  handle('game:note', (id, value) => { library.setNote(idOf(id), value); notify() })
  handle('game:remove', async (value) => {
    if (scan) await scan
    const id = idOf(value)
    if (running.has(id) || watching.has(id) || launching.has(id)) throw new Error('already-running')
    library.removeManual(id)
    notify()
  })
  handle('game:launch', (id) => launch(idOf(id)))
  handle('game:exit', async (value) => {
    const id = idOf(value)
    const child = children.get(id)
    if (child) { if (!child.kill()) throw new Error('game-not-running'); return }
    const target = platformProcesses.get(id)
    if (!target) throw new Error('game-not-running')
    await closeGameProcess(library.entry(id).location, target)
  })
  handle('game:install', async (value) => {
    const game = library.entry(idOf(value))
    if (game.installed) throw new Error('already-installed')
    if (game.platform === 'steam' && /^\d+$/.test(game.target)) await shell.openExternal('steam://install/' + game.target)
    else if (game.platform === 'epic') await shell.openExternal(protocolFor(game).replace('action=launch&silent=true','action=install'))
    else throw new Error('install-unavailable')
  })
  handle('game:cover', async (value) => {
    const id = idOf(value)
    const pick = await dialog.showOpenDialog(win!, {
      title: locale('Choose cover artwork', 'Izberite naslovnico'),
      properties: ['openFile'],
      filters: [{ name: 'PNG / JPEG', extensions: ['png', 'jpg', 'jpeg'] }],
    })
    if (pick.canceled) return
    const bytes = await smallFile(pick.filePaths[0], 12 * 1024 * 1024)
    const image = nativeImage.createFromBuffer(bytes)
    if (image.isEmpty()) throw new Error('invalid-image')
    const destination = path.join(app.getPath('userData'), 'artwork')
    await mkdir(destination, { recursive: true })
    const file = path.join(destination, randomUUID() + '.jpg')
    await writeFile(
      file,
      image.resize({ width: Math.min(image.getSize().width, 1600) }).toJPEG(88),
    )
    library.setCover(id, file)
    notify()
  })
  handle('game:reset-cover', value => { library.setCover(idOf(value), null); notify() })
  handle('game:achievements', async value => {
    const game = library.entry(idOf(value))
    if (game.platform !== 'steam') return null
    for (const root of await steamRoots()) {
      const result = await steamAchievements(root, game.target)
      if (result) return result
    }
    return null
  })
  handle('settings:preference', async (key, value) => {
    validatePreference(key, value)
    if (key === 'startup') {
      if (process.platform === 'linux') {
        if (!app.isPackaged) throw new Error('startup-unavailable')
        await setLinuxAutostart(value === true, process.env.APPIMAGE || process.execPath)
        value = await linuxAutostartEnabled()
      } else {
        const options = loginOptions()
        app.setLoginItemSettings({ ...options, openAtLogin: value === true })
        value = app.getLoginItemSettings(options).openAtLogin
      }
    }
    library.preference(key, value as string | boolean)
    if (key === 'refresh') schedule()
    if (key === 'tray' || key === 'language') updateTray()
    notify()
  })
  handle('settings:add-directory', async () => {
    const picked = await dialog.showOpenDialog(win!, {
      properties: ['openDirectory'],
    })
    if (picked.canceled) return
    const dir = await realpath(picked.filePaths[0])
    if (!localPath(dir)) throw new Error('invalid-directory')
    const dirs = library.settings().directories
    if (!dirs.some((d) => d.toLowerCase() === dir.toLowerCase()))
      library.directories([...dirs, dir])
    if (scan) await scan
    await refresh()
  })
  handle('settings:remove-directory', async (index) => {
    const dirs = library.settings().directories
    if (
      typeof index !== 'number' ||
      !Number.isInteger(index) ||
      index < 0 ||
      index >= dirs.length
    )
      throw new Error('invalid-directory')
    library.directories(dirs.filter((_, i) => i !== index))
    if (scan) await scan
    await refresh()
  })
  handle('window:action', (action) => {
    if (action === 'close') win!.close()
    else if (action === 'minimize') win!.minimize()
    else if (action === 'maximize') {
      if (win!.isMaximized()) win!.unmaximize()
      else win!.maximize()
    } else throw new Error('invalid-action')
  })
}
function createWindow() {
  win = new BrowserWindow({
    title: 'Revonilo Launcher',
    width: 1460,
    height: 930,
    minWidth: 780,
    minHeight: 570,
    frame: false,
    backgroundColor: '#090b10',
    icon,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: false,
      devTools: !app.isPackaged,
    },
  })
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  win.webContents.on('will-attach-webview', (e) => e.preventDefault())
  win.on('minimize', () => {
    if (tray) win?.hide()
  })
  win.on('close', (e) => {
    if (!quitting && tray) {
      e.preventDefault()
      win?.hide()
    }
  })
  win.on('closed', () => {
    win = null
  })
  win.once('ready-to-show', () => win?.show())
  return win.loadURL(documentURL)
}
if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', show)
  app.on('window-all-closed', () => app.quit())
  app.on('before-quit', () => {
    quitting = true
  })
  app.on('will-quit', () => {
    for (const id of running.keys()) checkpoint(id)
    clearInterval(periodic)
    clearTimeout(wishlistStart)
    clearInterval(wishlistInterval)
    library?.close()
  })
  app
    .whenReady()
    .then(async () => {
      ;({ autoUpdater } = await import('electron-updater'))
      app.setAppUserModelId('com.nexora.hub')
      if (!safeStorage.isEncryptionAvailable() || (process.platform === 'linux' && ['basic_text', 'unknown'].includes(safeStorage.getSelectedStorageBackend()))) throw new Error('Secure storage is unavailable. Unlock or install a Linux Secret Service keyring or KWallet, then restart Revonilo Launcher.')
      const prefix = 'nexora-encrypted-v1:'
      library = new Library(path.join(app.getPath('userData'), 'library.sqlite'), {
        encrypt: value => prefix + safeStorage.encryptString(value).toString('base64'),
        decrypt: value => value.startsWith(prefix) ? safeStorage.decryptString(Buffer.from(value.slice(prefix.length), 'base64')) : value,
      })
      const initialBackground = library.initializeBackground()
      if (process.platform === 'linux') {
        if (initialBackground && app.isPackaged) await setLinuxAutostart(true, process.env.APPIMAGE || process.execPath)
        library.preference('startup', await linuxAutostartEnabled())
      } else if (initialBackground && app.isPackaged) {
        app.setLoginItemSettings({ ...loginOptions(), openAtLogin: true })
      }
      if (process.platform === 'win32') library.preference('startup', app.getLoginItemSettings(loginOptions()).openAtLogin)
      session.defaultSession.setPermissionRequestHandler((_wc, _perm, cb) =>
        cb(false),
      )
      session.defaultSession.setPermissionCheckHandler(() => false)
      protocol.handle('nexora-art', async (request) => {
        try {
          const url = new URL(request.url)
          const [, kind, key] = url.pathname.split('/')
          if (url.host !== 'library' || !['cover', 'hero'].includes(kind))
            return new Response(null, { status: 404 })
          const row = library.entry(decodeURIComponent(key))
          const file =
            row.customCover || (kind === 'hero' && row.hero) || row.cover
          if (!file) return new Response(null, { status: 404 })
          const bytes = await smallFile(file, 12 * 1024 * 1024)
          return new Response(new Uint8Array(bytes), {
            headers: {
              'Content-Type': 'image/jpeg',
              'X-Content-Type-Options': 'nosniff',
            },
          })
        } catch {
          return new Response(null, { status: 404 })
        }
      })
      registerIPC()
      updateTray()
      schedule()
      const flushing = setInterval(() => {
        for (const id of running.keys()) checkpoint(id)
        if (running.size) notify()
      }, 30_000)
      flushing.unref()
      if (library.settings().refresh !== 'manual') void refresh().catch(report)
      await createWindow()
      configureUpdates()
      wishlistStart = setTimeout(() => void refreshWishlist().catch(report), 20000)
      wishlistStart.unref()
      wishlistInterval = setInterval(() => void refreshWishlist().catch(report), 6 * 60 * 60 * 1000)
      wishlistInterval.unref()
    })
    .catch((error) => {
      report(error)
      dialog.showErrorBox(
        'Revonilo Launcher',
        'The local library could not be opened. ' + String(error),
      )
      app.quit()
    })
}

