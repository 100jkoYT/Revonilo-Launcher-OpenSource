// This test installs and updates software. Run only on an ephemeral CI runner.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { existsSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { chromium } from 'playwright'

if (process.platform !== 'win32' || process.env.CI !== 'true') throw new Error('Run this test only on an isolated Windows CI runner')
const require = createRequire(import.meta.url)
const asar = require('@electron/asar')
const expected = require('../package.json').version
const profile = mkdtempSync(path.join(tmpdir(), 'nexora-update-'))
const db = new DatabaseSync(path.join(profile, 'library.sqlite'))
db.exec('CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)')
db.exec('CREATE TABLE games (id TEXT PRIMARY KEY, platform TEXT NOT NULL, title TEXT NOT NULL, location TEXT NOT NULL, target TEXT NOT NULL, installed INTEGER NOT NULL, size INTEGER NOT NULL, lastPlayed INTEGER NOT NULL DEFAULT 0, cover TEXT, hero TEXT, customCover TEXT, favorite INTEGER NOT NULL DEFAULT 0, seconds INTEGER NOT NULL DEFAULT 0)')
db.prepare('INSERT INTO games(id,platform,title,location,target,installed,size,favorite,seconds) VALUES(?,?,?,?,?,?,?,?,?)').run('manual:fixture', 'manual', 'Fixture Game', 'C:\\Fixture', 'C:\\Fixture\\game.exe', 1, 0, 1, 1234)
const setting = db.prepare('INSERT INTO meta VALUES (?, ?)')
setting.run('backgroundDefaultsV1', 'true')
setting.run('tray', 'false')
setting.run('refresh', '"manual"')
db.close()
const installDir = path.join(process.env.LOCALAPPDATA, 'Programs', 'nexora-hub')
const executable = path.join(installDir, 'Nexora Hub.exe')
const archive = path.join(installDir, 'resources', 'app.asar')
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
const installedVersion = () => {
  try {
    asar.uncacheAll()
    return JSON.parse(asar.extractFile(archive, 'package.json').toString()).version
  } catch { return null }
}
async function launch() {
  const child = spawn(executable, [`--user-data-dir=${profile}`, '--remote-debugging-port=0'], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
  let output = ''
  child.stdout.on('data', data => { output += data })
  child.stderr.on('data', data => { output += data })
  let match
  for (let i = 0; i < 300; i++) {
    match = output.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/\S+)/)
    if (match || child.exitCode !== null) break
    await wait(100)
  }
  if (!match) throw new Error(`App did not start: ${output}`)
  let browser
  try { browser = await chromium.connectOverCDP(match[1], { timeout: 10000 }) }
  catch (error) { child.kill(); throw new Error(`Cannot connect to application: ${String(error)}\nExit code: ${child.exitCode}\n${output}`) }
  let page
  for (let i = 0; i < 300; i++) {
    page = browser.contexts().flatMap(context => context.pages()).find(candidate => candidate.url().includes('index.html'))
    if (page) break
    await wait(100)
  }
  if (!page) throw new Error(`No window: ${output}`)
  await page.waitForFunction(() => Boolean(window.hub), null, { timeout: 30000 })
  return { child, browser, page, output: () => output }
}
async function main() {
  assert.equal(installedVersion(), '0.1.4-alpha.0')
  const first = await launch()
  await first.page.evaluate(async () => { await window.hub.preference('theme', 'light'); await window.hub.preference('language', 'sl') })
  if (process.env.REVONILO_TEST_CANDIDATE === 'true') {
    // A clean exit flushes Chromium's encryption key before testing the upgrade.
    await wait(5000)
    const oldUpdate = (await first.page.evaluate(() => window.hub.snapshot())).update
    await Promise.race([first.page.evaluate(() => window.hub.window('close')).catch(() => {}), wait(5000)])
    for (let i = 0; i < 100 && first.child.exitCode === null; i++) await wait(100)
    if (first.child.exitCode === null) throw new Error('Old application did not close cleanly')
    console.log('Chromium profile state exists:', existsSync(path.join(profile, 'Local State')))
    if (oldUpdate === 'ready') {
      for (let i = 0; i < 60 && installedVersion() === '0.1.4-alpha.0'; i++) await wait(1000)
      if (installedVersion() === '0.1.4-alpha.0') throw new Error('Previous update did not finish')
    }
    await wait(3000)
    // The runner is disposable; stop an application reopened by the older updater.
    spawnSync('taskkill.exe', ['/F', '/IM', 'Nexora Hub.exe', '/T'], { stdio: 'ignore' })
    await wait(1500)
    const setup = path.resolve('release', `Revonilo-Launcher-${expected}-x64-Setup.exe`)
    const result = spawnSync(setup, ['/S'], { windowsHide: true, timeout: 120000 })
    if (result.error || result.status !== 0) throw new Error(`Candidate installer failed: ${result.error || result.status}`)
  } else {
    let status = ''
    for (let attempt = 0; attempt < 180; attempt++) {
      const next = (await first.page.evaluate(() => window.hub.snapshot())).update
      if (next !== status) console.log('Updater status:', next)
      status = next
      if (status === 'ready') break
      if (status === 'error' || status === 'unconfigured') throw new Error(`Updater status: ${status}`)
      await wait(1000)
    }
    assert.equal(status, 'ready', 'Update did not finish downloading')
    // Restarting the application may close CDP before the IPC call resolves.
    await Promise.race([
      first.page.evaluate(() => window.hub.installUpdate()).catch(() => {}),
      wait(10000),
    ])
  }
  console.log('Update requested; waiting for installer')
  for (let i = 0; i < 60 && installedVersion() !== expected; i++) await wait(1000)
  if (installedVersion() !== expected) console.error('Application output:', first.output())
  assert.equal(installedVersion(), expected, 'New version was not installed')
  await first.browser.close().catch(() => {})
  // The NSIS updater can reopen the application. This VM is dedicated to this test.
  spawnSync('taskkill.exe', ['/F', '/IM', 'Nexora Hub.exe', '/T'], { stdio: 'ignore' })
  await wait(1500)
  const second = await launch()
  try {
    const snapshot = await second.page.evaluate(() => window.hub.snapshot())
    assert.equal(snapshot.version, expected)
    assert.equal(snapshot.settings.theme, 'light')
    assert.equal(snapshot.settings.language, 'sl')
    assert.equal(snapshot.games[0]?.title, 'Fixture Game')
    assert.equal(snapshot.games[0]?.favorite, true)
    assert.equal(snapshot.games[0]?.seconds, 1234)
    assert.equal(await second.page.title(), 'Revonilo Launcher')
    console.log(`Updated to ${expected}; preferences and library survived installation.`)
  } finally { second.child.kill(); await second.browser.close().catch(() => {}) }
}
main().catch(error => {
  console.error(error)
  spawnSync('taskkill.exe', ['/F', '/IM', 'Nexora Hub.exe', '/T'], { stdio: 'ignore' })
  process.exit(1)
})
