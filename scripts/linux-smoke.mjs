// Runs only in an isolated Linux CI desktop; never uses a real user's profile.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { chromium } from 'playwright'

const root = mkdtempSync(path.join(tmpdir(), 'nexora-smoke-'))
// For an upgrade check, exercise the real default path within an isolated XDG root.
const checkDefaultPath = Boolean(process.env.REVONILO_OLD_APPRUN)
const profile = checkDefaultPath ? path.join(root, 'config', 'Nexora Hub') : path.join(root, 'profile')
const gameDir = path.join(root, 'game')
mkdirSync(profile, { recursive: true })
mkdirSync(gameDir)
const source = path.join(gameDir, 'fixture.c')
const game = path.join(gameDir, 'fixture')
writeFileSync(source, '#include <unistd.h>\nint main(void) { sleep(120); return 0; }\n')
const build = spawnSync('cc', [source, '-o', game], { encoding: 'utf8' })
if (build.status !== 0) throw new Error(`Unable to build fixture: ${build.stderr}`)
const db = new DatabaseSync(path.join(profile, 'library.sqlite'))
db.exec('CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL); CREATE TABLE games (id TEXT PRIMARY KEY, platform TEXT NOT NULL, title TEXT NOT NULL, location TEXT NOT NULL, target TEXT NOT NULL, installed INTEGER NOT NULL, size INTEGER NOT NULL, lastPlayed INTEGER NOT NULL DEFAULT 0, cover TEXT, hero TEXT, customCover TEXT, favorite INTEGER NOT NULL DEFAULT 0, seconds INTEGER NOT NULL DEFAULT 0);')
const setting = db.prepare('INSERT INTO meta VALUES(?,?)')
setting.run('backgroundDefaultsV1', 'true')
setting.run('tray', 'false')
setting.run('refresh', '"manual"')
db.prepare('INSERT INTO games(id,platform,title,location,target,installed,size) VALUES(?,?,?,?,?,?,?)').run('manual:fixture', 'manual', 'Fixture Game', gameDir, game, 1, 0)
db.close()

const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
async function start(executable = path.resolve('squashfs-root/AppRun')) {
  const child = spawn(executable, [
    '--no-sandbox', '--password-store=gnome-libsecret', '--remote-debugging-port=0', ...(checkDefaultPath ? [] : [`--user-data-dir=${profile}`]),
  ], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, HOME: root, XDG_CONFIG_HOME: path.join(root, 'config') } })
  let output = ''
  child.stdout.on('data', data => { output += data })
  child.stderr.on('data', data => { output += data })
  let match
  for (let i = 0; i < 300; i++) {
    match = output.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/\S+)/)
    if (match || child.exitCode !== null) break
    await wait(100)
  }
  if (!match) { child.kill(); throw new Error(`Application failed to start: ${output}`) }
  const browser = await chromium.connectOverCDP(match[1])
  let page
  for (let i = 0; i < 300; i++) {
    page = browser.contexts().flatMap(context => context.pages()).find(candidate => candidate.url().includes('index.html'))
    if (page) break
    await wait(100)
  }
  if (!page) { child.kill(); throw new Error(`No application window: ${output}`) }
  await page.waitForFunction(() => Boolean(window.hub), null, { timeout: 30000 })
  return { child, browser, page }
}
async function stop(session) {
  // Closing the window can disconnect CDP before the IPC promise resolves.
  await session.page.evaluate(() => window.hub.window('close')).catch(error => {
    if (!session.page.isClosed()) throw error
  })
  for (let i = 0; i < 100 && session.child.exitCode === null; i++) await wait(100)
  if (session.child.exitCode === null) { session.child.kill(); throw new Error('Application did not exit') }
  await session.browser.close().catch(() => {})
}
async function main() {
  let session = await start(process.env.REVONILO_OLD_APPRUN || undefined)
  try {
    const initial = await session.page.evaluate(() => window.hub.snapshot())
    assert.equal(initial.os, 'linux')
    assert.equal(initial.games.find(item => item.id === 'manual:fixture')?.title, 'Fixture Game')
    await session.page.evaluate(async () => {
      await window.hub.favorite('manual:fixture', true)
      await window.hub.preference('theme', 'light')
      await window.hub.launch('manual:fixture')
    })
    assert.equal((await session.page.evaluate(() => window.hub.snapshot())).games[0].running, true)
    await wait(2200)
    await session.page.evaluate(() => window.hub.exitGame('manual:fixture'))
    await session.page.waitForFunction(async () => !(await window.hub.snapshot()).games[0].running, null, { timeout: 10000 })
    await stop(session)
    session = await start()
    const restored = await session.page.evaluate(() => window.hub.snapshot())
    assert.equal(await session.page.title(), 'Revonilo Launcher')
    assert.equal(restored.settings.theme, 'light')
    assert.equal(restored.games[0].favorite, true)
    assert.ok(restored.games[0].seconds >= 2)
    await session.page.evaluate(async () => {
      await window.hub.collectionCreate('Weekend')
      const collection = (await window.hub.snapshot()).collections[0]
      await window.hub.collectionGame(collection.id, 'manual:fixture', true)
      await window.hub.setGameNote('manual:fixture', 'Fixture note')
    })
    await stop(session)
    session = await start()
    const saved = await session.page.evaluate(() => window.hub.snapshot())
    assert.equal(saved.collections[0].name, 'Weekend')
    assert.deepEqual(saved.collections[0].gameIds, ['manual:fixture'])
    assert.equal(saved.notes['manual:fixture'], 'Fixture note')
    await stop(session)
    assert.equal(readFileSync(path.join(profile, 'library.sqlite')).includes(Buffer.from('Fixture Game')), false)
    console.log('Linux packaged application: startup, launch, exit, tracked time and persistence passed.')
  } finally { if (session.child.exitCode === null) session.child.kill() }
}
main().catch(error => { console.error(error); process.exitCode = 1 })

