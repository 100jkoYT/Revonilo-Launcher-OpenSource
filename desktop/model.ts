import type { Platform, Transfer } from '../shared/contracts'
export interface Entry {
  id: string
  platform: Platform
  title: string
  location: string
  target: string
  installed: boolean
  size: number
  lastPlayed: number
  cover: string | null
  hero: string | null
}
export interface Scan {
  platform: Platform
  entries: Entry[]
  complete: boolean
  warnings: string[]
  transfers?: Transfer[]
}
export interface Integration {
  platform: Platform
  detect(custom: string[]): Promise<Scan>
}
