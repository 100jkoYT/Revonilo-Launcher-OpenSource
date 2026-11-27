import path from 'node:path'
import { access, open, realpath, stat } from 'node:fs/promises'
import { constants } from 'node:fs'
export async function directory(file: string) {
  return stat(file)
    .then((info) => info.isDirectory())
    .catch(() => false)
}
export function within(root: string, target: string) {
  const relative = path.relative(root, target)
  return (
    relative === '' ||
    (!relative.startsWith('..' + path.sep) &&
      relative !== '..' &&
      !path.isAbsolute(relative))
  )
}
export async function smallFile(file: string, limit = 4 * 1024 * 1024) {
  const handle = await open(file, 'r')
  try {
    const info = await handle.stat()
    if (!info.isFile() || info.size > limit) throw new Error('file-size')
    const buffer = Buffer.alloc(info.size)
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0)
    return buffer.subarray(0, bytesRead)
  } finally {
    await handle.close()
  }
}
export function localPath(value: unknown): value is string {
  if (process.platform === 'linux') return typeof value === 'string' && path.isAbsolute(value) && !hasControlCharacters(value)
  return (
    typeof value === 'string' &&
    /^[a-z]:[\\/]/i.test(value) &&
    !value.slice(2).includes(':') &&
    !hasControlCharacters(value)
  )
}
export const hasControlCharacters = (value: string) =>
  [...value].some((c) => c.charCodeAt(0) < 32)
export async function checkedExe(input: string) {
  if (process.platform === 'linux') {
    if (!localPath(input)) throw new Error('invalid-exe')
    const file = await realpath(input).catch(() => { throw new Error('missing-game') })
    const info = await stat(file)
    if (!info.isFile()) throw new Error('invalid-exe')
    await access(file, constants.X_OK).catch(() => { throw new Error('invalid-exe') })
    const handle = await open(file, 'r')
    try {
      const header = Buffer.alloc(4)
      if ((await handle.read(header, 0, 4, 0)).bytesRead !== 4 || !header.equals(Buffer.from([0x7f, 0x45, 0x4c, 0x46]))) throw new Error('invalid-exe')
    } finally { await handle.close() }
    return file
  }
  if (!localPath(input) || path.extname(input).toLowerCase() !== '.exe')
    throw new Error('invalid-exe')
  const file = await realpath(input).catch(() => {
    throw new Error('missing-game')
  })
  if (
    !localPath(file) ||
    path.extname(file).toLowerCase() !== '.exe' ||
    within(process.env.SystemRoot ?? 'C:\\Windows', file)
  )
    throw new Error('invalid-exe')
  const handle = await open(file, 'r')
  try {
    const info = await handle.stat()
    const header = Buffer.alloc(64)
    if (
      !info.isFile() ||
      (await handle.read(header, 0, 64, 0)).bytesRead !== 64 ||
      header.readUInt16LE(0) !== 0x5a4d
    )
      throw new Error('invalid-exe')
    const offset = header.readUInt32LE(60)
    const signature = Buffer.alloc(4)
    if (
      offset < 64 ||
      offset + 4 > info.size ||
      (await handle.read(signature, 0, 4, offset)).bytesRead !== 4 ||
      signature.readUInt32LE(0) !== 0x4550
    )
      throw new Error('invalid-exe')
  } finally {
    await handle.close()
  }
  return file
}
