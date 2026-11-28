import path from 'node:path'
import os from 'node:os'
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises'
import { hasControlCharacters } from './files'
const marker = '# Managed by Nexora Hub'
function configFile() {
  return path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'autostart', 'nexora-hub.desktop')
}
export async function linuxAutostartEnabled() {
  try { return (await readFile(configFile(), 'utf8')).startsWith(marker + '\n') }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false; throw error }
}
export async function setLinuxAutostart(enabled: boolean, executable: string) {
  const file = configFile()
  if (!enabled) {
    if (await linuxAutostartEnabled()) await unlink(file)
    return
  }
  if (!path.isAbsolute(executable) || hasControlCharacters(executable)) throw new Error('invalid-startup-path')
  try {
    const existing = await readFile(file, 'utf8')
    if (!existing.startsWith(marker + '\n')) throw new Error('autostart-file-conflict')
  } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error }
  const escaped = executable.replace(/%/g, '%%').replace(/[\\"\x60$]/g, '\\$&')
  await mkdir(path.dirname(file), { recursive: true })
  await writeFile(file, marker + '\n[Desktop Entry]\nType=Application\nName=Revonilo Launcher\nExec="' + escaped + '"\nTerminal=false\nX-GNOME-Autostart-enabled=true\n', { mode: 0o600 })
}

