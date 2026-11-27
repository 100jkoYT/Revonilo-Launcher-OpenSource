import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const key = resolve(process.env.NEXORA_UPDATE_SIGN_KEY_FILE || '.tools/nexora-update-private.pem')
if (!existsSync(key)) throw new Error('The update signing key is missing. Set NEXORA_UPDATE_SIGN_KEY_FILE to the private key.')
const command = join(dirname(dirname(require.resolve('electron-builder'))), 'cli.js')
const result = spawnSync(process.execPath, [command, '--win', 'nsis', '--x64', '--publish', 'never', ...process.argv.slice(2)], {
  stdio: 'inherit',
  env: { ...process.env, ELECTRON_BUILDER_UPDATE_SIGN_KEY_FILE: key },
})
process.exitCode = result.status ?? 1
