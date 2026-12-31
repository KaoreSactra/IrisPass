import type { ThemeId } from './themes'

export interface VaultInfo { name: string; pending: boolean; synced: boolean; cloud: boolean; open: boolean; keyFile: string | null }
export interface GroupInfo { id: string; name: string; depth: number; recycle: boolean; icon: number }
export interface EntryInfo { id: string; groupId: string; title: string; username: string; url: string; hasTotp: boolean; recycled: boolean; tags: string[]; expired: boolean; icon: string | null; urls: string[]; iconId: number; color: string; expiresAt: number | null }
export interface Attachment { name: string; size: number }
export interface Attribute { name: string; value: string; protected: boolean }
export interface HistoryItem { index: number; date: number; title: string; username: string; url: string }
export interface HealthItem { id: string; title: string; username: string; problems: string[] }
export interface EntryData { id: string | null; groupId: string; title: string; username: string; password: string; url: string; notes: string; otp: string; recovery: string; attachments: Attachment[]; tags: string[]; expires: number | null; urls: string[]; attributes: Attribute[]; iconId: number | null; color: string; sequence: string; autotype: boolean; windows: string[] }
export interface PickerItem { id: string; title: string; username: string; vault: string; matched: boolean }
export interface VaultSettings { name: string; defaultUser: string; historyMax: number; recycleBin: boolean; mirror: string }
export interface TypingSettings { shortcut: string; confirm: boolean; delay: number }
export type KeyFileAction = 'new' | 'existing' | 'remove'
export type EntryAction =
  | 'autotype' | `autotype-${string}` | 'restore' | 'clone' | 'expire' | 'delete' | 'openUrl' | 'favicon'
  | `copy:${string}` | `tag:${string}`
export type MenuCommand = 'edit' | 'new' | 'refresh' | 'removed' | 'error' | 'qr' | 'picker' | 'cleared'
export interface Tree { vault: string; defaultUser: string; groups: GroupInfo[]; entries: EntryInfo[] }
export interface Totp { code: string; remaining: number }
export interface Settings { theme: ThemeId; idleMinutes: number; clipboardSeconds: number; closeToTray: boolean; openAtLogin: boolean; hideFromCapture: boolean; checkUpdates: boolean; lockOnMinimize: boolean; autotypeShortcut: string; autotypeConfirm: boolean; typingDelay: number; authMode: 'gh' | 'token'; repo: string | null }
export interface SyncStatus { state: 'off' | 'idle' | 'syncing' | 'offline' | 'error'; message: string }
export interface AppState { unlocked: string | null; lastVault: string | null; removed: string[]; version: string; vaults: VaultInfo[]; sync: SyncStatus; settings: Settings }
export interface GenOptions { length: number; upper: boolean; lower: boolean; digits: boolean; symbols: boolean; excludeSimilar: boolean; symbolSet: string }

export interface PhraseOptions { words: number; separator: string; capitalize: boolean; number: boolean }

export interface Api {
  state(): Promise<AppState>
  create(name: string, password: string, withKeyFile: boolean, cloud: boolean): Promise<string | null>
  select(name: string): Promise<void>
  setCloud(name: string, enabled: boolean): Promise<void>
  removeVault(name: string): Promise<void>
  checkUpdates(): Promise<string>
  setCheckUpdates(enabled: boolean): Promise<void>
  setTheme(theme: ThemeId): Promise<void>
  restoreVault(name: string): Promise<void>
  vaultMenu(name: string): Promise<void>
  importVault(): Promise<void>
  pickKeyFile(): Promise<string | null>
  unlock(name: string, password: string, keyFile: string | null): Promise<void>
  lock(name: string | null): Promise<void>
  tree(): Promise<Tree>
  entry(id: string): Promise<EntryData>
  saveEntry(data: EntryData): Promise<string>
  deleteEntry(id: string): Promise<void>
  addGroup(parentId: string, name: string): Promise<void>
  renameGroup(id: string, name: string): Promise<void>
  deleteGroup(id: string): Promise<void>
  copy(id: string, field: string): Promise<void>
  entryMenu(id: string): Promise<void>
  groupMenu(id: string): Promise<void>
  history(id: string): Promise<HistoryItem[]>
  restoreHistory(id: string, index: number): Promise<void>
  health(): Promise<HealthItem[]>
  importCsv(): Promise<string | null>
  exportCsv(): Promise<string | null>
  passphrase(options: PhraseOptions): Promise<string>
  pickDatabase(): Promise<string | null>
  mergeFile(path: string, password: string, keyFile: string | null): Promise<string>
  totpQr(id: string): Promise<string>
  entryAction(id: string, action: EntryAction): Promise<string | null>
  totp(id: string): Promise<Totp | null>
  generate(options: GenOptions): Promise<string>
  connectGitHub(mode: 'gh' | 'token', token: string, repoName: string): Promise<void>
  disconnectGitHub(): Promise<void>
  syncNow(): Promise<void>
  setTimers(idleMinutes: number, clipboardSeconds: number): Promise<void>
  installExtensionBridge(): Promise<string>
  setStartup(closeToTray: boolean, openAtLogin: boolean): Promise<void>
  setHideFromCapture(enabled: boolean): Promise<void>
  setLockOnMinimize(enabled: boolean): Promise<void>
  setTyping(settings: TypingSettings): Promise<void>
  pickType(id: string | null): Promise<void>
  genOptions(): Promise<{ chars: GenOptions; words: PhraseOptions }>
  moveEntries(ids: string[], groupId: string): Promise<void>
  selectionMenu(ids: string[]): Promise<void>
  vaultSettings(): Promise<VaultSettings>
  saveVaultSettings(settings: VaultSettings): Promise<void>
  changeKeyFile(current: string, action: KeyFileAction): Promise<string | null>
  changePassword(current: string, next: string): Promise<void>
  addAttachment(id: string): Promise<Attachment[]>
  saveAttachment(id: string, name: string): Promise<void>
  removeAttachment(id: string, name: string): Promise<Attachment[]>
}

export const API_METHODS = [
  'state', 'create', 'importVault', 'pickKeyFile', 'unlock', 'lock', 'tree', 'entry', 'saveEntry', 'deleteEntry',
  'addGroup', 'renameGroup', 'deleteGroup', 'copy', 'totp', 'generate', 'connectGitHub', 'disconnectGitHub',
  'syncNow', 'setTimers', 'installExtensionBridge', 'setStartup', 'changePassword', 'addAttachment',
  'saveAttachment', 'removeAttachment', 'entryMenu', 'entryAction',
  'groupMenu', 'history', 'restoreHistory', 'health', 'importCsv', 'exportCsv',
  'passphrase', 'pickDatabase', 'mergeFile', 'totpQr', 'select', 'setCloud', 'removeVault', 'checkUpdates', 'setCheckUpdates', 'setTheme', 'restoreVault', 'vaultMenu', 'setHideFromCapture', 'setLockOnMinimize', 'setTyping', 'pickType',
  'genOptions', 'moveEntries', 'selectionMenu', 'vaultSettings', 'saveVaultSettings', 'changeKeyFile'
] as const satisfies readonly (keyof Api)[]
