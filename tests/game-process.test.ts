import { test } from 'node:test'
import assert from 'node:assert/strict'
import { matchingProcesses } from '../desktop/game-process'

test('only processes inside the game installation can be selected', { skip: process.platform !== 'win32' }, () => {
  const input = [
    { pid: 12, executable: 'C:\\Games\\Example\\bin\\game.exe' },
    { pid: 13, executable: 'C:\\Games\\Example-extra\\game.exe' },
    { pid: 14, executable: 'C:\\Games\\Example\\launcher.cmd' },
    { pid: 0, executable: 'C:\\Games\\Example\\bad.exe' },
  ]
  assert.deepEqual(matchingProcesses('C:\\Games\\Example', input), [input[0]])
  assert.deepEqual(matchingProcesses('\\\\server\\games', input), [])
})
