import { createServer } from 'vite'
import { spawn, spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const tsc = require.resolve('typescript/bin/tsc')
const config = ['-p', 'tsconfig.desktop.json']
const result = spawnSync(process.execPath, [tsc, ...config], {
  stdio: 'inherit',
})
if (result.status !== 0) process.exit(result.status ?? 1)
const server = await createServer()
await server.listen()
server.printUrls()
const env = { ...process.env, NEXORA_DEV: '1' }
delete env.ELECTRON_RUN_AS_NODE
const child = spawn(require('electron'), ['.', ...process.argv.slice(2)], {
  stdio: 'inherit',
  env,
})
process.once('SIGINT', () => child.kill())
child.once('exit', async (code) => {
  await server.close()
  process.exitCode = code ?? 0
})
