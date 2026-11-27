import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { manualGame } from '../desktop/integrations/manual'
import { matchingProcesses } from '../desktop/game-process'
import { linuxAutostartEnabled, setLinuxAutostart } from '../desktop/linux-autostart'

test('Linux import validates executable ELF files and preserves path case', { skip: process.platform !== 'linux' }, async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'nexora-linux-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const file = path.join(dir, 'Example')
  await writeFile(file, Buffer.from([0x7f, 0x45, 0x4c, 0x46, 0]))
  await chmod(file, 0o700)
  assert.equal((await manualGame(file)).target, file)
  assert.deepEqual(matchingProcesses(dir, [{ pid: 42, executable: file }, { pid: 43, executable: dir + '-else/game' }]), [{ pid: 42, executable: file }])
  await chmod(file, 0o600)
  await assert.rejects(manualGame(file))
})

test('autostart writes escaped desktop entry and does not overwrite foreign entries', async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'nexora-autostart-'))
  const previous = process.env.XDG_CONFIG_HOME
  process.env.XDG_CONFIG_HOME = dir
  t.after(async () => { if (previous === undefined) delete process.env.XDG_CONFIG_HOME; else process.env.XDG_CONFIG_HOME = previous; await rm(dir, { recursive: true, force: true }) })
  await setLinuxAutostart(true, process.execPath)
  assert.equal(await linuxAutostartEnabled(), true)
  const file = path.join(dir, 'autostart', 'nexora-hub.desktop')
  assert.match(await readFile(file, 'utf8'), /Exec="/)
  await setLinuxAutostart(false, process.execPath)
  assert.equal(await linuxAutostartEnabled(), false)
  await writeFile(file, 'foreign')
  await assert.rejects(setLinuxAutostart(true, process.execPath), /autostart-file-conflict/)
  assert.equal(await readFile(file, 'utf8'), 'foreign')
})
