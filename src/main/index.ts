import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, nativeImage, powerMonitor, shell, Tray } from 'electron'
import { randomInt } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import * as vault from './vault'
import * as features from './features'
import { passphrase, totpQr } from './generator'
import { siteOf } from './features'
import { kdbxweb } from './kdbx'
import { totp } from './totp'
import { config, persist, vaultState } from './store'
import { connect } from './github'
import { disconnect, onSync, setCloud, syncNow, syncStatus } from './sync'
import { installBridge, startBridge } from './bridge'
import { escapeKeys, sendKeys } from './autotype'
import { fetchFavicon } from './favicon'
import { API_METHODS, type Api, type EntryAction, type GenOptions, type MenuCommand } from '../shared/types'

let window: BrowserWindow | null = null
let tray: Tray | null = null
let quitting = false
let clipboardTimer: NodeJS.Timeout | undefined
let copied: string | null = null

const changed = (): void => window?.webContents.send('changed')

const resource = (name: string): string => app.isPackaged ? join(process.resourcesPath, name) : join(app.getAppPath(), 'resources', name)

function showWindow(): void {
  if (!window) return createWindow()
  window.restore()
  window.show()
  window.focus()
}

function createTray(): void {
  tray = new Tray(nativeImage.createFromPath(resource('tray.png')).resize({ width: 16, height: 16 }))
  tray.setToolTip('IrisPass')
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Abrir', click: showWindow },
    { label: 'Bloquear', click: () => lockNow() },
    { type: 'separator' },
    { label: 'Sair', click: () => app.quit() }
  ]))
  tray.on('click', showWindow)
}

/** Só vale no app instalado: em desenvolvimento registraria o electron.exe. */
function applyLoginItem(): void {
  if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: config().openAtLogin, args: ['--hidden'] })
}

/** Limpa só se a área de transferência ainda tiver o que o IrisPass copiou. */
async function clearClipboard(): Promise<void> {
  clearTimeout(clipboardTimer)
  const value = copied
  copied = null
  if (value !== null && (await clipboard.readText()) === value) clipboard.clear()
}

async function copyText(value: string): Promise<void> {
  await clearClipboard()
  await clipboard.writeText(value)
  copied = value
  clipboardTimer = setTimeout(() => void clearClipboard(), config().clipboardSeconds * 1000)
}

/** Minimiza o IrisPass e digita na janela que estava atrás. */
async function autotype(id: string, mode: EntryAction): Promise<void> {
  const data = vault.entryData(id)
  const user = escapeKeys(data.username)
  const pass = escapeKeys(data.password)
  const url = escapeKeys(data.url)
  const sequences: Record<string, string> = {
    autotype: `${user}{TAB}${pass}{ENTER}`,
    'autotype-user': user, 'autotype-user-enter': `${user}{ENTER}`,
    'autotype-pass': pass, 'autotype-pass-enter': `${pass}{ENTER}`,
    'autotype-url': url, 'autotype-url-enter': `${url}{ENTER}`,
    'autotype-totp': totp(data.otp)?.code ?? ''
  }
  const keys = sequences[mode]
  if (!keys) throw new Error('Não há o que digitar')
  window?.minimize()
  await new Promise((resolve) => setTimeout(resolve, 700))
  if (window?.isFocused()) throw new Error('Deixe a janela de destino logo atrás do IrisPass')
  await sendKeys(keys)
}

async function perform(id: string, action: EntryAction): Promise<string | null> {
  if (action.startsWith('copy:')) {
    const field = action.slice(5)
    const data = vault.entryData(id)
    const known: Record<string, string> = {
      title: data.title, username: data.username, password: data.password, url: data.url, notes: data.notes,
      totp: totp(data.otp)?.code ?? '', 'password-totp': data.password + (totp(data.otp)?.code ?? '')
    }
    await copyText(field.startsWith('attr:') ? vault.rawField(id, field.slice(5)) : known[field] ?? '')
  } else if (action.startsWith('tag:')) thenSync(await vault.toggleTag(id, action.slice(4)))
  else if (action === 'clone') return thenSync(await vault.cloneEntry(id))
  else if (action === 'restore') thenSync(await features.restoreEntry(id))
  else if (action === 'expire') thenSync(await vault.expireEntry(id))
  else if (action === 'openUrl') await shell.openExternal(siteOf(vault.entryData(id).url).href)
  else if (action === 'favicon') {
    const icon = await fetchFavicon(siteOf(vault.entryData(id).url))
    thenSync(await vault.setIcon(id, icon))
  } else if (action === 'delete') {
    const recycled = vault.findEntry(kdbxDb(), id).recycled
    const { response } = await dialog.showMessageBox(window!, {
      type: 'warning', buttons: ['Cancelar', recycled ? 'Excluir de vez' : 'Excluir'], defaultId: 0, cancelId: 0,
      message: recycled ? 'Excluir esta entrada de vez?' : 'Mover esta entrada para a lixeira?',
      detail: vault.entryData(id).title
    })
    if (response !== 1) return null
    thenSync(await vault.deleteEntry(id))
    return 'removed'
  } else await autotype(id, action)
  return null
}

function kdbxDb(): kdbxweb.Kdbx {
  const db = vault.currentDb()
  if (!db) throw new Error('Cofre bloqueado')
  return db
}

const toRenderer = (command: MenuCommand, value: string): void => window?.webContents.send('menu', command, value)

function entryMenu(id: string): void {
  const data = vault.entryData(id)
  const act = (action: EntryAction) => (): void => {
    perform(id, action).then(
      (result) => {
        if (action === 'clone' && result) toRenderer('edit', result)
        else if (result === 'removed') toRenderer('removed', id)
        else if (!action.startsWith('copy:') && !action.startsWith('autotype') && action !== 'openUrl' && action !== 'delete')
          toRenderer('refresh', id)
      },
      (error: Error) => { showWindow(); toRenderer('error', error.message) }
    )
  }
  const tags = vault.allTags()
  const extra = vault.customFields(id)
  // Os atalhos aparecem no menu, mas quem os trata é a janela (registerAccelerator: false).
  const item = (label: string, click: () => void, accelerator?: string, enabled = true): Electron.MenuItemConstructorOptions =>
    ({ label, click, accelerator, enabled, registerAccelerator: false })
  Menu.buildFromTemplate([
    item('Copiar nome de usuário', act('copy:username'), 'Ctrl+B', !!data.username),
    item('Copiar senha', act('copy:password'), 'Ctrl+C', !!data.password),
    item('Copiar URL', act('copy:url'), 'Ctrl+U', !!data.url),
    { label: 'Copiar atributo', submenu: [
      item('Título', act('copy:title')), item('Notas', act('copy:notes'), undefined, !!data.notes),
      ...extra.map((name) => item(name, act(`copy:attr:${name}`)))
    ] },
    { label: 'TOTP', submenu: [
      item('Copiar código', act('copy:totp'), 'Ctrl+T', !!data.otp),
      item('Copiar senha + código', act('copy:password-totp'), undefined, !!data.otp),
      item('Mostrar QR code…', () => toRenderer('qr', id), undefined, !!data.otp),
      item(data.otp ? 'Ver ou alterar chave…' : 'Configurar…', () => toRenderer('edit', id))
    ] },
    { label: 'Etiquetas', submenu: [
      ...tags.map((tag): Electron.MenuItemConstructorOptions => ({ label: tag, type: 'checkbox', checked: data.tags.includes(tag), click: act(`tag:${tag}`) })),
      ...(tags.length ? [{ type: 'separator' as const }] : []),
      item('Nova etiqueta…', () => toRenderer('edit', id))
    ] },
    { type: 'separator' },
    { label: 'Executar digitação automática', submenu: [
      item('{USERNAME}{TAB}{PASSWORD}{ENTER}', act('autotype'), 'Ctrl+Shift+V'),
      item('{USERNAME}', act('autotype-user'), undefined, !!data.username),
      item('{USERNAME}{ENTER}', act('autotype-user-enter'), undefined, !!data.username),
      item('{PASSWORD}', act('autotype-pass'), undefined, !!data.password),
      item('{PASSWORD}{ENTER}', act('autotype-pass-enter'), undefined, !!data.password),
      item('{URL}', act('autotype-url'), undefined, !!data.url),
      item('{URL}{ENTER}', act('autotype-url-enter'), undefined, !!data.url),
      ...(data.otp ? [item('{TOTP}', act('autotype-totp'))] : [])
    ] },
    { type: 'separator' },
    ...(vault.findEntry(kdbxDb(), id).recycled ? [item('Restaurar entrada', act('restore'))] : []),
    item('Editar entrada…', () => toRenderer('edit', id), 'Ctrl+E'),
    item('Caducar entrada', act('expire')),
    item('Clonar entrada', act('clone'), 'Ctrl+K'),
    item('Eliminar entrada', act('delete'), 'Delete'),
    item('Nova entrada…', () => toRenderer('new', ''), 'Ctrl+N'),
    { type: 'separator' },
    item('Abrir URL', act('openUrl'), 'Ctrl+Shift+U', !!data.url),
    item('Baixar favicon', act('favicon'), 'Ctrl+Shift+D', !!data.url)
  ]).popup({ window: window! })
}

function groupMenu(id: string): void {
  const { groups } = vault.tree()
  const position = groups.findIndex((g) => g.id === id)
  const selected = groups[position]
  if (!selected) return
  const report = (task: () => Promise<string | null>): void => {
    task().then(
      async (message) => { if (message) await dialog.showMessageBox(window!, { type: 'info', message }) },
      (error: Error) => toRenderer('error', error.message)
    )
  }
  const item = (label: string, task: () => Promise<unknown>): Electron.MenuItemConstructorOptions =>
    ({ label, click: () => report(async () => { thenSync(await task()); return null }) })

  if (selected.recycle) {
    Menu.buildFromTemplate([item('Esvaziar lixeira', async () => {
      const { response } = await dialog.showMessageBox(window!, {
        type: 'warning', buttons: ['Cancelar', 'Excluir de vez'], defaultId: 0, cancelId: 0,
        message: 'Excluir de vez tudo o que está na lixeira?'
      })
      if (response === 1) await features.emptyRecycleBin()
    })]).popup({ window: window! })
    return
  }

  // Destinos: qualquer grupo fora da lixeira, menos o próprio e os que estão dentro dele.
  let after = position + 1
  while (after < groups.length && groups[after]!.depth > selected.depth) after++
  const targets = groups.filter((g, i) => !g.recycle && (i < position || i >= after))
  const root = selected.depth === 0
  Menu.buildFromTemplate([
    ...(root ? [] : [
      item('Mover para cima', () => vault.shiftGroup(id, -1)),
      item('Mover para baixo', () => vault.shiftGroup(id, 1)),
      { label: 'Mover para', submenu: targets.map((g) => item('    '.repeat(g.depth) + (g.depth ? g.name : 'Raiz'), () => vault.moveGroup(id, g.id))) },
      item('Clonar grupo', () => vault.cloneGroup(id)),
      { type: 'separator' as const }
    ]),
    item('Ordenar subgrupos de A a Z', () => vault.sortGroups(id, 1)),
    item('Ordenar subgrupos de Z a A', () => vault.sortGroups(id, -1)),
    { type: 'separator' },
    { label: 'Baixar favicons do grupo', click: () => report(async () => {
      const { done, failed } = thenSync(await features.downloadGroupFavicons(id))
      return `Ícones baixados: ${done}. Sem ícone: ${failed}.`
    }) }
  ]).popup({ window: window! })
}

function lockNow(): void {
  if (!vault.unlockedName()) return
  vault.lock()
  void clearClipboard()
  changed()
}

function generate({ length, ...sets }: GenOptions): string {
  const pools = [
    sets.upper && 'ABCDEFGHJKLMNPQRSTUVWXYZ', sets.lower && 'abcdefghijkmnopqrstuvwxyz',
    sets.digits && '23456789', sets.symbols && '!@#$%&*()-_=+[]{};:,.?'
  ].filter((p): p is string => !!p)
  if (!pools.length) throw new Error('Escolha ao menos um tipo de caractere')
  const size = Math.min(128, Math.max(pools.length, Math.floor(length) || 20))
  const all = pools.join('')
  const chars = pools.map((p) => p[randomInt(p.length)]!)
  while (chars.length < size) chars.push(all[randomInt(all.length)]!)
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    ;[chars[i], chars[j]] = [chars[j]!, chars[i]!]
  }
  return chars.join('')
}

/** Depois de uma alteração local, envia em segundo plano. */
const thenSync = <T>(value: T): T => {
  void syncNow()
  return value
}

const api: Api = {
  async state() {
    const cfg = config()
    return {
      unlocked: vault.unlockedName(),
      lastVault: cfg.lastVault,
      vaults: vault.localVaults().map((name) => {
        const state = vaultState(name)
        const cloud = !state.localOnly
        return {
          name, cloud, open: !!vault.dbOf(name), keyFile: cfg.keyFiles[name] ?? null,
          pending: !!cfg.repo && cloud && state.dirty, synced: !!cfg.repo && cloud && !state.dirty
        }
      }),
      sync: syncStatus(),
      settings: { idleMinutes: cfg.idleMinutes, clipboardSeconds: cfg.clipboardSeconds, closeToTray: cfg.closeToTray, openAtLogin: cfg.openAtLogin, hideFromCapture: cfg.hideFromCapture, authMode: cfg.authMode, repo: cfg.repo }
    }
  },
  async create(name, password, withKeyFile, cloud) {
    let keyFile: Uint8Array | null = null
    let path: string | null = null
    if (withKeyFile) {
      const result = await dialog.showSaveDialog(window!, {
        title: 'Salvar arquivo-chave (guarde fora do repositório)', defaultPath: `${name}.keyx`,
        filters: [{ name: 'Arquivo-chave', extensions: ['keyx'] }]
      })
      if (result.canceled || !result.filePath) throw new Error('Criação cancelada')
      path = result.filePath
      keyFile = await kdbxweb.Credentials.createRandomKeyFile(2)
      // flag wx: nunca sobrescreve um arquivo-chave que pode abrir outro cofre.
      writeFileSync(path, keyFile, { flag: 'wx' })
    }
    await vault.createVault(name, password, keyFile, path, cloud)
    return thenSync(path)
  },
  async importVault() {
    const result = await dialog.showOpenDialog(window!, { properties: ['openFile'], filters: [{ name: 'Cofre KeePass', extensions: ['kdbx'] }] })
    if (result.canceled) return
    let cloud = true
    if (config().repo) {
      const { response } = await dialog.showMessageBox(window!, {
        type: 'question', buttons: ['Só neste PC', 'Enviar ao GitHub'], defaultId: 0, cancelId: 0,
        message: 'Sincronizar este cofre com o GitHub?'
      })
      cloud = response === 1
    }
    vault.importFile(result.filePaths[0]!, cloud)
    thenSync(null)
  },
  async pickKeyFile() {
    const result = await dialog.showOpenDialog(window!, { properties: ['openFile'] })
    return result.canceled ? null : result.filePaths[0]!
  },
  async unlock(name, password, keyFile) {
    // Abre com a cópia local na hora; o que mudou no GitHub chega logo em seguida.
    await vault.unlock(name, password, keyFile)
    thenSync(null)
  },
  async lock(name) {
    if (!name) return lockNow()
    vault.lock(name)
    void clearClipboard()
    changed()
  },
  async select(name) {
    await vault.select(name)
    changed()
  },
  async setCloud(name, enabled) {
    let deleteRemote = false
    if (!enabled && config().repo && vaultState(name).sha) {
      const { response } = await dialog.showMessageBox(window!, {
        type: 'question', buttons: ['Cancelar', 'Manter a cópia lá', 'Apagar do GitHub'], defaultId: 1, cancelId: 0,
        message: `Parar de sincronizar "${name}"`,
        detail: 'Mesmo apagando, as versões antigas continuam no histórico do repositório. Em outros PCs, desligue também.'
      })
      if (response === 0) return
      deleteRemote = response === 2
    }
    await setCloud(name, enabled, deleteRemote)
    thenSync(null)
  },
  async tree() { return vault.tree() },
  async entry(id) { return vault.entryData(id) },
  async saveEntry(data) { return thenSync(await vault.saveEntry(data)) },
  async deleteEntry(id) { thenSync(await vault.deleteEntry(id)) },
  async addGroup(parent, name) { thenSync(await vault.addGroup(parent, name)) },
  async renameGroup(id, name) { thenSync(await vault.renameGroup(id, name)) },
  async deleteGroup(id) { thenSync(await vault.deleteGroup(id)) },
  async copy(id, field) {
    const data = vault.entryData(id)
    const value = field === 'totp' ? totp(data.otp)?.code ?? '' : field === 'username' ? data.username : data.password
    await copyText(value)
  },
  async entryMenu(id) { entryMenu(id) },
  async groupMenu(id) { groupMenu(id) },
  async passphrase(options) { return passphrase(options) },
  async pickDatabase() {
    const result = await dialog.showOpenDialog(window!, { properties: ['openFile'], filters: [{ name: 'Cofre KeePass', extensions: ['kdbx'] }] })
    return result.canceled ? null : result.filePaths[0]!
  },
  async mergeFile(path, password, keyFile) {
    await syncNow()
    return thenSync(await features.mergeFile(path, password, keyFile))
  },
  async totpQr(id) {
    const data = vault.entryData(id)
    return totpQr(data.otp, data.title, data.username)
  },
  async history(id) { return features.history(id) },
  async restoreHistory(id, index) { thenSync(await features.restoreHistory(id, index)) },
  async health() { return features.health() },
  async importCsv() {
    const result = await dialog.showOpenDialog(window!, { properties: ['openFile'], filters: [{ name: 'CSV', extensions: ['csv'] }] })
    if (result.canceled) return null
    const count = thenSync(await features.importCsv(readFileSync(result.filePaths[0]!, 'utf8')))
    return `${count} entradas importadas no grupo "Importado". Apague o arquivo CSV: ele tem as senhas abertas.`
  },
  async exportCsv() {
    const { response } = await dialog.showMessageBox(window!, {
      type: 'warning', buttons: ['Cancelar', 'Exportar'], defaultId: 0, cancelId: 0,
      message: 'O CSV guarda todas as senhas sem criptografia.', detail: 'Apague o arquivo assim que terminar de usar.'
    })
    if (response !== 1) return null
    const result = await dialog.showSaveDialog(window!, { defaultPath: `${vault.unlockedName()}.csv`, filters: [{ name: 'CSV', extensions: ['csv'] }] })
    if (result.canceled || !result.filePath) return null
    writeFileSync(result.filePath, features.exportCsv())
    return 'CSV exportado. Apague-o quando terminar.'
  },
  entryAction: perform,
  async totp(id) { return totp(vault.entryData(id).otp) },
  async generate(options) { return generate(options) },
  async connectGitHub(mode, token, repoName) {
    await connect(mode, token, repoName)
    await syncNow()
  },
  async disconnectGitHub() { disconnect() },
  syncNow,
  async setTimers(idle, clip) {
    const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, Math.floor(v) || min))
    Object.assign(config(), { idleMinutes: clamp(idle, 1, 240), clipboardSeconds: clamp(clip, 5, 300) })
    persist()
  },
  installExtensionBridge: installBridge,
  async setStartup(closeToTray, openAtLogin) {
    Object.assign(config(), { closeToTray: !!closeToTray, openAtLogin: !!openAtLogin })
    persist()
    applyLoginItem()
  },
  async setHideFromCapture(enabled) {
    config().hideFromCapture = !!enabled
    persist()
    window?.setContentProtection(config().hideFromCapture)
  },
  async changePassword(current, next) {
    if (config().repo && !vaultState(vault.unlockedName() ?? '').localOnly) {
      // Sem isso, uma alteração remota ficaria presa na senha antiga.
      await syncNow()
      if (syncStatus().state !== 'idle') throw new Error(`Sincronize antes de trocar a senha. ${syncStatus().message}`)
    }
    await vault.changePassword(current, next)
    await syncNow()
  },
  async addAttachment(id) {
    const result = await dialog.showOpenDialog(window!, { properties: ['openFile'] })
    if (result.canceled) return vault.entryData(id).attachments
    return thenSync(await vault.addAttachment(id, result.filePaths[0]!))
  },
  async saveAttachment(id, name) {
    const result = await dialog.showSaveDialog(window!, { defaultPath: basename(name) })
    if (!result.canceled && result.filePath) writeFileSync(result.filePath, vault.attachmentData(id, name))
  },
  async removeAttachment(id, name) { return thenSync(await vault.removeAttachment(id, name)) }
}

function createWindow(): void {
  window = new BrowserWindow({
    width: 1100, height: 720, minWidth: 860, minHeight: 560, backgroundColor: '#121316', title: 'IrisPass', show: false, icon: resource('tray.png'),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'), contextIsolation: true, sandbox: true,
      devTools: !app.isPackaged, spellcheck: false
    }
  })
  // Fica fora de gravações, transmissões e compartilhamento de tela.
  window.setContentProtection(config().hideFromCapture)
  // O Windows pode perder a marca quando a janela volta da bandeja.
  window.on('show', () => window?.setContentProtection(config().hideFromCapture))
  window.once('ready-to-show', () => { if (!process.argv.includes('--hidden')) window?.show() })
  window.on('close', (event) => {
    if (quitting || !config().closeToTray) return
    event.preventDefault()
    window?.hide()
  })
  window.on('closed', () => { window = null })
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url)
    return { action: 'deny' }
  })
  window.webContents.on('will-navigate', (event) => event.preventDefault())
  if (process.env.ELECTRON_RENDERER_URL) void window.loadURL(process.env.ELECTRON_RENDERER_URL)
  else void window.loadFile(join(__dirname, '../renderer/index.html'))
}

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', showWindow)
  void app.whenReady().then(() => {
    // Sem a barra File/Edit/View/Window nem os atalhos de navegador (recarregar, zoom, inspetor).
    Menu.setApplicationMenu(null)
    for (const method of API_METHODS)
      ipcMain.handle(method, (_event, ...args: unknown[]) => (api[method] as (...a: unknown[]) => Promise<unknown>)(...args))
    onSync(changed)
    vault.onVaultChange(changed)
    startBridge()
    createWindow()
    createTray()
    applyLoginItem()
    void syncNow()
    setInterval(() => void syncNow(), 60_000)
    setInterval(() => { if (powerMonitor.getSystemIdleTime() >= config().idleMinutes * 60) lockNow() }, 5_000)
    powerMonitor.on('lock-screen', lockNow)
    powerMonitor.on('suspend', lockNow)
  })
  app.on('before-quit', () => { quitting = true })
  app.on('before-quit', () => { if (copied !== null) clipboard.clear() })
  app.on('window-all-closed', () => app.quit())
}
