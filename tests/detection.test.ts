import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { detectSteam } from '../desktop/integrations/steam'
import { detectEpic } from '../desktop/integrations/epic'
import { manualGame, refreshManual } from '../desktop/integrations/manual'
import { parseVdf } from '../desktop/integrations/vdf'
import { protocolFor } from '../desktop/launch-target'
import { checkedExe } from '../desktop/files'

async function root(t: TestContext) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'nexora-test-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  return dir
}
function manifest(id: string, folder: string, flags = '4') {
  return (
    '"AppState" { "appid" "' +
    id +
    '" "name" "Fixture" "installdir" "' +
    folder +
    '" "StateFlags" "' +
    flags +
    '" "SizeOnDisk" "1024" "LastPlayed" "100" }'
  )
}
test('Steam follows secondary and legacy libraries and deduplicates the same app', async (t) => {
  const dir = await root(t)
  const secondary = path.join(dir, 'Other')
  const mainApps = path.join(dir, 'steamapps')
  const otherApps = path.join(secondary, 'steamapps')
  await mkdir(mainApps)
  await mkdir(path.join(otherApps, 'common', 'Game'), { recursive: true })
  const cache = path.join(dir, 'appcache', 'librarycache', '42')
  await mkdir(cache, { recursive: true })
  await writeFile(path.join(cache, 'library_hero.jpg'), 'art fixture')
  const revision = path.join(cache, 'a'.repeat(40))
  await mkdir(revision)
  await writeFile(path.join(revision, 'library_header.jpg'), 'cover fixture')
  await writeFile(
    path.join(mainApps, 'libraryfolders.vdf'),
    '"libraryfolders" { "1" { "path" ' +
      JSON.stringify(secondary) +
      ' } "2" ' +
      JSON.stringify(secondary) +
      ' }',
  )
  await writeFile(
    path.join(mainApps, 'appmanifest_42.acf'),
    manifest('42', 'Old'),
  )
  await writeFile(
    path.join(otherApps, 'appmanifest_42.acf'),
    manifest('42', 'Game', '6'),
  )
  const result = await detectSteam([dir], [otherApps])
  assert.equal(result.complete, true)
  assert.equal(result.entries.length, 1)
  assert.equal(result.entries[0].installed, true)
  assert.equal(result.entries[0].lastPlayed, 100000)
  assert.equal(result.entries[0].size, 1024)
  assert.equal(result.entries[0].hero, path.join(cache, 'library_hero.jpg'))
  assert.equal(
    result.entries[0].cover,
    path.join(revision, 'library_header.jpg'),
  )
  assert.equal(protocolFor(result.entries[0]), 'steam://rungameid/42')
})
test('Steam transfer snapshots use active state flags and ignore completed download counters', async (t) => {
  const dir = await root(t)
  const apps = path.join(dir, 'steamapps')
  await mkdir(apps)
  const file = path.join(apps, 'appmanifest_7.acf')
  const active = manifest('7', 'Example', '1048576').replace(
    '}',
    '"BytesDownloaded" "256" "BytesToDownload" "1024" }',
  )
  await writeFile(file, active)
  assert.deepEqual((await detectSteam([dir])).transfers, [
    {
      id: 'steam:7',
      title: 'Fixture',
      state: 'downloading',
      completed: 256,
      total: 1024,
    },
  ])
  await writeFile(file, active.replace('1048576', '4'))
  assert.deepEqual((await detectSteam([dir])).transfers, [])
})
test('Steam rejects traversal, damaged manifests and redistributables; incomplete installs stay unavailable', async (t) => {
  const dir = await root(t)
  const apps = path.join(dir, 'steamapps')
  await mkdir(path.join(apps, 'common', 'Game'), { recursive: true })
  await Promise.all(
    [
      ['1', '../outside'],
      ['2', 'Game', '2'],
      ['228980', 'Game'],
    ].map(([id, folder, flags]) =>
      writeFile(
        path.join(apps, 'appmanifest_' + id + '.acf'),
        manifest(id, folder, flags),
      ),
    ),
  )
  await writeFile(path.join(apps, 'appmanifest_3.acf'), '"AppState" {')
  const result = await detectSteam([dir])
  assert.deepEqual(
    result.entries.map((e) => [e.id, e.installed]),
    [['steam:2', false]],
  )
  assert.deepEqual(result.warnings, ['steam-scan'])
  assert.equal(result.complete, false)
  assert.throws(() => parseVdf('"bad" {'))
})
test('Epic reads complete base games, escapes the launch tuple, and ignores DLC and partial installs', async (t) => {
  const dir = await root(t)
  const game = path.join(dir, 'Installed')
  await mkdir(game)
  await writeFile(path.join(game, 'play.exe'), 'fixture')
  const item = {
    DisplayName: 'Example',
    AppName: 'Artifact',
    CatalogItemId: 'Item',
    CatalogNamespace: 'Sandbox',
    InstallLocation: game,
    LaunchExecutable: 'play.exe',
    InstallSize: 100,
  }
  await writeFile(path.join(dir, 'base.item'), '\uFEFF' + JSON.stringify(item))
  await writeFile(
    path.join(dir, 'dlc.item'),
    JSON.stringify({ ...item, MainGameAppName: 'Other' }),
  )
  await writeFile(
    path.join(dir, 'partial.item'),
    JSON.stringify({ ...item, bIsIncompleteInstall: true }),
  )
  const result = await detectEpic([dir])
  assert.equal(result.complete, true)
  assert.equal(result.entries.length, 1)
  assert.equal(result.entries[0].installed, true)
  assert.equal(
    protocolFor(result.entries[0]),
    'com.epicgames.launcher://apps/Sandbox%3AItem%3AArtifact?action=launch&silent=true',
  )
  await rm(path.join(game, 'play.exe'))
  assert.equal((await detectEpic([dir])).entries[0].installed, false)
})
test('Epic quarantines malformed items and unsafe launch metadata', async (t) => {
  const dir = await root(t)
  await writeFile(path.join(dir, 'broken.item'), '{broken')
  await writeFile(
    path.join(dir, 'escape.item'),
    JSON.stringify({
      DisplayName: 'Fixture',
      AppName: 'Example',
      InstallLocation: dir,
      LaunchExecutable: '../outside.exe',
    }),
  )
  const result = await detectEpic([dir])
  assert.equal(result.complete, false)
  assert.equal(result.entries.length, 0)
  assert.throws(() => protocolFor({ platform: 'steam', target: '42/other' }))
  assert.throws(() =>
    protocolFor({ platform: 'epic', target: 'game?other=value' }),
  )
  assert.throws(() => protocolFor({ platform: 'manual', target: 'whatever' }))
})
test('manual imports identify the same PE, reject other file types, and notice missing files', { skip: process.platform !== 'win32' }, async (t) => {
  const dir = await root(t)
  const file = path.join(dir, 'My Game.exe')
  const bytes = Buffer.alloc(512)
  bytes.writeUInt16LE(0x5a4d, 0)
  bytes.writeUInt32LE(128, 60)
  bytes.writeUInt32LE(0x4550, 128)
  await writeFile(file, bytes)
  const game = await manualGame(file)
  assert.equal(game.title, 'My Game')
  assert.equal((await manualGame(file)).id, game.id)
  assert.equal((await refreshManual([game]))[0].installed, true)
  await writeFile(file, 'not a PE')
  await assert.rejects(checkedExe(file), /invalid-exe/)
  assert.equal((await refreshManual([game]))[0].installed, false)
  await assert.rejects(checkedExe(path.join(dir, 'x.cmd')), /invalid-exe/)
  await assert.rejects(
    checkedExe('\\\\machine\\share\\game.exe'),
    /invalid-exe/,
  )
})
