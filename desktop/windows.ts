import path from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
const exec = promisify(execFile)
export const windows = process.env.SystemRoot ?? 'C:\\Windows'
export async function powershell<T>(source: string, params: Record<string,string> = {}): Promise<T> {
  const binary = path.join(windows, 'System32/WindowsPowerShell/v1.0/powershell.exe')
  const { stdout } = await exec(binary, ['-NoLogo','-NoProfile','-NonInteractive','-Command',
    "[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false); $ErrorActionPreference='Stop'; " + source],
    { windowsHide: true, timeout: 30000, maxBuffer: 8 * 1024 * 1024, env: { ...process.env, ...params } })
  return JSON.parse(stdout.replace(/^\uFEFF/, '').trim())
}
