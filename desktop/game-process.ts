import path from 'node:path'
import { powershell } from './windows'
import { localPath, within } from './files'
import { readdir, readlink, realpath } from 'node:fs/promises'

export interface GameProcess {
  pid: number
  executable: string
}

export function matchingProcesses(location: string, processes: GameProcess[]) {
  if (!localPath(location)) return []
  return processes.filter((candidate) =>
    Number.isSafeInteger(candidate.pid) && candidate.pid > 0 &&
    localPath(candidate.executable) &&
    (process.platform === 'linux' || path.extname(candidate.executable).toLowerCase() === '.exe') &&
    (process.platform === 'linux' ? within(location, candidate.executable) : within(location.toLowerCase(), candidate.executable.toLowerCase())),
  )
}

export async function findGameProcesses(location: string): Promise<GameProcess[]> {
  if (process.platform === 'linux') {
    const canonical = await realpath(location)
    const names = await readdir('/proc')
    const processes = await Promise.all(names.filter(name => /^\d+$/.test(name)).map(async name => {
      const executable = await readlink('/proc/' + name + '/exe').catch(() => '')
      return { pid: Number(name), executable }
    }))
    return matchingProcesses(canonical, processes)
  }
  const processes = await powershell<GameProcess[]>(
    "$p = @(Get-Process | Where-Object { $_.Path -and $_.Path.StartsWith($env:NEXORA_GAME_DIR, [StringComparison]::OrdinalIgnoreCase) } | Sort-Object @{Expression={ $_.MainWindowHandle -ne 0 };Descending=$true} | ForEach-Object { @{pid=$_.Id; executable=$_.Path} }); ConvertTo-Json -InputObject $p -Compress",
    { NEXORA_GAME_DIR: location.endsWith(path.sep) ? location : location + path.sep },
  )
  return matchingProcesses(location, processes)
}

export async function closeGameProcess(location: string, target: GameProcess) {
  if (process.platform === 'linux') location = await realpath(location)
  if (!matchingProcesses(location, [target]).length) throw new Error('game-not-running')
  if (process.platform === 'linux') {
    const executable = await readlink('/proc/' + target.pid + '/exe').catch(() => '')
    if (executable !== target.executable) throw new Error('game-not-running')
    process.kill(target.pid, 'SIGTERM')
    return
  }
  const closed = await powershell<boolean>(
    "$p=Get-Process -Id ([int]$env:NEXORA_PID) -ErrorAction SilentlyContinue; $ok=$false; if($p -and $p.Path -and $p.Path.Equals($env:NEXORA_EXE,[StringComparison]::OrdinalIgnoreCase)) { $started=$p.StartTime; if($p.CloseMainWindow()) { $null=$p.WaitForExit(5000) }; $current=Get-Process -Id $p.Id -ErrorAction SilentlyContinue; if($current -and $current.Path -and $current.Path.Equals($env:NEXORA_EXE,[StringComparison]::OrdinalIgnoreCase) -and $current.StartTime -eq $started) { Stop-Process -Id $current.Id -Force -ErrorAction Stop; $null=$current.WaitForExit(5000) }; $ok=!(Get-Process -Id $p.Id -ErrorAction SilentlyContinue) }; ConvertTo-Json -InputObject $ok -Compress",
    { NEXORA_PID: String(target.pid), NEXORA_EXE: target.executable },
  )
  if (!closed) throw new Error('cannot-close-game')
}
