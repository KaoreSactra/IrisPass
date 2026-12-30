import { app } from 'electron'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync, copyFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import type { KdbxEditState } from 'kdbxweb'
import type { ThemeId } from '../shared/themes'
import type { GenOptions, PhraseOptions } from '../shared/types'

export interface VaultState { sha: string | null; dirty: boolean; editState: KdbxEditState | null; localOnly?: boolean; removed?: boolean; mirror?: string; mirrorSha?: string }
export interface Config {
  idleMinutes: number
  clipboardSeconds: number
  closeToTray: boolean
  openAtLogin: boolean
  hideFromCapture: boolean
  lockOnMinimize: boolean
  autotypeShortcut: string
  autotypeConfirm: boolean
  typingDelay: number
  generator: GenOptions
  phrase: PhraseOptions
  authMode: 'gh' | 'token'
  token: string | null
  repo: string | null
  lastVault: string | null
  keyFiles: Record<string, string>
  paired: string[]
  pipe: string
  checkUpdates: boolean
  theme: ThemeId
  vaults: Record<string, VaultState>
}

const file = (): string => join(app.getPath('userData'), 'irispass.json')
export const vaultDir = (): string => join(app.getPath('userData'), 'vaults')
export const vaultPath = (name: string): string => join(vaultDir(), `${name}.kdbx`)

/** Grava em arquivo temporário e renomeia, para nunca deixar um arquivo pela metade. */
export function writeAtomic(path: string, data: string | Uint8Array, backup = false): void {
  mkdirSync(dirname(path), { recursive: true })
  if (backup && existsSync(path)) copyFileSync(path, `${path}.bak`)
  writeFileSync(`${path}.tmp`, data)
  renameSync(`${path}.tmp`, path)
}

let cache: Config | null = null

export function config(): Config {
  if (cache) return cache
  const defaults: Config = { idleMinutes: 5, clipboardSeconds: 20, closeToTray: true, openAtLogin: false, hideFromCapture: true, lockOnMinimize: false, autotypeShortcut: 'Ctrl+Alt+A', autotypeConfirm: true, typingDelay: 10,
    generator: { length: 20, upper: true, lower: true, digits: true, symbols: true, excludeSimilar: true, symbolSet: '!@#$%&*()-_=+[]{};:,.?' },
    phrase: { words: 6, separator: '-', capitalize: false, number: false }, authMode: 'gh', token: null, repo: null, lastVault: null, keyFiles: {}, paired: [], pipe: '', checkUpdates: true, theme: 'padrao', vaults: {} }
  cache = existsSync(file()) ? { ...defaults, ...(JSON.parse(readFileSync(file(), 'utf8')) as Partial<Config>) } : defaults
  return cache
}

export function persist(): void {
  writeAtomic(file(), JSON.stringify(config(), null, 2))
}

export function vaultState(name: string): VaultState {
  return (config().vaults[name] ??= { sha: null, dirty: true, editState: null })
}

export function assertName(name: string): string {
  const clean = name.trim()
  if (!/^[\p{L}\p{N} _-]{1,60}$/u.test(clean)) throw new Error('Nome inválido: use letras, números, espaço, - ou _')
  return clean
}
