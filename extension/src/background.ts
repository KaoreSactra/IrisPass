import type { ContentMessage, Credentials, Match, Message, Part, Pending, Reply, Status } from './messages'

const HOST = 'com.irispass.host'
const PENDING_TTL = 120_000

let port: chrome.runtime.Port | null = null
const waiting = new Map<string, { resolve: (value: unknown) => void; reject: (error: Error) => void }>()

function connect(): chrome.runtime.Port {
  if (port) return port
  const current = chrome.runtime.connectNative(HOST)
  current.onMessage.addListener((reply: { id: string; ok: boolean; data?: unknown; error?: string; theme?: string }) => {
    // O app manda o tema em toda resposta; popup e páginas acompanham.
    if (reply.theme) void chrome.storage.local.set({ theme: reply.theme })
    const entry = waiting.get(reply.id)
    waiting.delete(reply.id)
    if (reply.ok) entry?.resolve(reply.data)
    else entry?.reject(new Error(reply.error))
  })
  current.onDisconnect.addListener(() => {
    void chrome.runtime.lastError
    port = null
    waiting.forEach((w) => w.reject(new Error('no-host')))
    waiting.clear()
  })
  port = current
  return current
}

async function token(): Promise<string> {
  const stored = (await chrome.storage.local.get('token')) as { token?: string }
  if (stored.token) return stored.token
  const created = [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('')
  await chrome.storage.local.set({ token: created })
  return created
}

async function app<T>(type: string, extra: Record<string, unknown> = {}): Promise<T> {
  const auth = await token()
  return new Promise<T>((resolve, reject) => {
    const id = crypto.randomUUID()
    waiting.set(id, { resolve: resolve as (value: unknown) => void, reject })
    connect().postMessage({ id, type, token: auth, ...extra })
  })
}

async function code(): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(await token()))
  return [...new Uint8Array(digest).slice(0, 3)].map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase()
}

// Login capturado fica só em memória (storage.session), por no máximo dois minutos.
interface Capture { url: string; username: string; password: string; at: number }
const key = (tabId: number): string => `capture-${tabId}`

async function capture(tabId: number): Promise<Capture | null> {
  const stored = (await chrome.storage.session.get(key(tabId)))[key(tabId)] as Capture | undefined
  if (!stored) return null
  if (Date.now() - stored.at < PENDING_TTL) return stored
  await chrome.storage.session.remove(key(tabId))
  return null
}

async function activeTab(): Promise<chrome.tabs.Tab> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  if (!tab?.id || !tab.url) throw new Error('Sem aba ativa')
  return tab
}

async function handle(message: Message, sender: chrome.runtime.MessageSender): Promise<unknown> {
  // A URL vem sempre do navegador (sender), nunca do conteúdo da página.
  const url = sender.url ?? ''
  const tabId = sender.tab?.id
  const fromPopup = !sender.tab && url.startsWith(chrome.runtime.getURL(''))
  switch (message.kind) {
    case 'matches':
      return (await app<{ entries: Match[] }>('matches', { url })).entries
    case 'credentials':
      return app<Credentials>('credentials', { url, entryId: message.entryId })
    case 'capture':
      if (tabId !== undefined) {
        const value: Capture = { url, username: message.username, password: message.password, at: Date.now() }
        await chrome.storage.session.set({ [key(tabId)]: value })
      }
      return null
    case 'pending': {
      const found = tabId === undefined ? null : await capture(tabId)
      if (!found) return null
      const { status } = await app<{ status: string }>('check', { url: found.url, username: found.username, password: found.password })
      if (status === 'same') {
        await chrome.storage.session.remove(key(tabId!))
        return null
      }
      return { username: found.username, host: new URL(found.url).hostname, status } as Pending
    }
    case 'confirmSave': {
      const found = tabId === undefined ? null : await capture(tabId)
      if (!found) throw new Error('O pedido expirou')
      await app('save', { url: found.url, username: found.username, password: found.password })
      await chrome.storage.session.remove(key(tabId!))
      return null
    }
    case 'dismissSave':
      if (tabId !== undefined) await chrome.storage.session.remove(key(tabId))
      return null
    case 'focus':
      return app('focus')
    case 'status':
    case 'pair':
    case 'popupMatches':
    case 'popupFill': {
      if (!fromPopup) throw new Error('Pedido não permitido')
      if (message.kind === 'status') return { ...(await app<Omit<Status, 'code'>>('status')), code: await code() }
      if (message.kind === 'pair') return app('pair')
      const tab = await activeTab()
      if (message.kind === 'popupMatches') return (await app<{ entries: Match[] }>('matches', { url: tab.url })).entries
      const credentials = await app<Credentials>('credentials', { url: tab.url, entryId: message.entryId })
      await chrome.tabs.sendMessage(tab.id!, { kind: 'fill', origin: new URL(tab.url!).origin, credentials }, { frameId: 0 })
      return null
    }
  }
}

chrome.runtime.onMessage.addListener((message: Message, sender, respond: (reply: Reply<unknown>) => void) => {
  if (sender.id !== chrome.runtime.id) return false
  handle(message, sender).then(
    (data) => respond({ ok: true, data }),
    (error: Error) => respond({ ok: false, error: error.message })
  )
  return true
})

const MENU: [Part, string][] = [
  ['both', 'Preencher usuário e senha'],
  ['user', 'Preencher usuário'],
  ['password', 'Preencher senha'],
  ['totp', 'Preencher código TOTP']
]

function createMenus(): void {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: 'irispass', title: 'Iris-Pass', contexts: ['editable'] })
    for (const [id, title] of MENU) chrome.contextMenus.create({ id, title, parentId: 'irispass', contexts: ['editable'] })
  })
}

chrome.runtime.onInstalled.addListener(createMenus)
chrome.runtime.onStartup.addListener(createMenus)

// A senha é pedida pela própria página (sender.url), como no botão IP.
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (tab?.id === undefined) return
  const message: ContentMessage = { kind: 'menu', part: info.menuItemId as Part }
  void chrome.tabs.sendMessage(tab.id, message, { frameId: info.frameId ?? 0 }).catch(() => undefined)
})

chrome.commands.onCommand.addListener((command) => {
  if (command !== 'fill') return
  void activeTab().then((tab) => chrome.tabs.sendMessage(tab.id!, { kind: 'shortcut' })).catch(() => undefined)
})
