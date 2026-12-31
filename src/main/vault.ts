import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { basename, extname } from 'node:path'
import { createDb, kdbxweb, makeCredentials, text, toBuffer } from './kdbx'
import { imageType } from './favicon'
import { assertName, config, persist, vaultDir, vaultPath, vaultState, writeAtomic } from './store'
import type { Attachment, EntryData, EntryInfo, GroupInfo, Tree } from '../shared/types'

/** Cofres desbloqueados; cada um continua separado, e um deles está na tela. */
const sessions = new Map<string, kdbxweb.Kdbx>()
let active: string | null = null
let queue: Promise<unknown> = Promise.resolve()
const changeListeners: (() => void)[] = []

/** Toda operação que altera cofres passa por esta fila: edição e sincronização nunca se atropelam. */
export function exclusive<T>(task: () => Promise<T> | T): Promise<T> {
  const next = queue.then(task)
  queue = next.catch(() => undefined)
  return next
}

export const onVaultChange = (listener: () => void): void => { changeListeners.push(listener) }
export const unlockedName = (): string | null => active
export const currentDb = (): kdbxweb.Kdbx | null => (active ? sessions.get(active) ?? null : null)
export const dbOf = (name: string): kdbxweb.Kdbx | undefined => sessions.get(name)
export const openVaults = (): [string, kdbxweb.Kdbx][] => [...sessions]

/** Entra na fila: uma alteração pendente nunca cai no cofre errado. */
export const select = (name: string): Promise<void> =>
  exclusive(() => {
    if (!sessions.has(name)) throw new Error('Cofre bloqueado')
    active = name
    config().lastVault = name
    persist()
  })

export function localVaults(): string[] {
  if (!existsSync(vaultDir())) return []
  return readdirSync(vaultDir()).filter((f) => f.endsWith('.kdbx')).map((f) => f.slice(0, -5)).sort()
}

function open(): { name: string; db: kdbxweb.Kdbx } {
  const db = currentDb()
  if (!db) throw new Error('Cofre bloqueado')
  return { name: active!, db }
}

/** Salva o cofre no disco e marca como pendente de envio. */
export async function commit(name = open().name): Promise<void> {
  const db = sessions.get(name)
  if (!db) throw new Error('Cofre bloqueado')
  db.cleanup({ historyRules: true, customIcons: true, binaries: true })
  const data = await db.save()
  writeAtomic(vaultPath(name), new Uint8Array(data), true)
  const state = vaultState(name)
  state.dirty = true
  state.editState = db.getLocalEditState()
  persist()
}

export async function mutate<T>(change: (db: kdbxweb.Kdbx) => T): Promise<T> {
  const { name } = open()
  const result = await exclusive(async () => {
    if (open().name !== name) throw new Error('O cofre foi fechado antes de salvar')
    const value = change(open().db)
    await commit(name)
    return value
  })
  changeListeners.forEach((l) => l())
  return result
}

function show(name: string, db: kdbxweb.Kdbx, keyFilePath: string | null): void {
  sessions.set(name, db)
  active = name
  const cfg = config()
  cfg.lastVault = name
  if (keyFilePath) cfg.keyFiles[name] = keyFilePath
  else delete cfg.keyFiles[name]
  persist()
}

export async function createVault(rawName: string, password: string, keyFile: Uint8Array | null, keyFilePath: string | null, cloud: boolean): Promise<void> {
  const name = assertName(rawName)
  if (existsSync(vaultPath(name))) throw new Error('Já existe um cofre com esse nome')
  if (!password) throw new Error('Digite uma senha mestra')
  await exclusive(async () => {
    const db = createDb(name, makeCredentials(password, keyFile))
    delete config().vaults[name]
    show(name, db, keyFilePath)
    vaultState(name).localOnly = !cloud
    await commit(name)
  })
  changeListeners.forEach((l) => l())
}

export function importFile(source: string, cloud: boolean): void {
  if (extname(source).toLowerCase() !== '.kdbx') throw new Error('Escolha um arquivo .kdbx')
  const name = assertName(basename(source, extname(source)))
  if (existsSync(vaultPath(name))) throw new Error('Já existe um cofre com esse nome')
  mkdirSync(vaultDir(), { recursive: true })
  copyFileSync(source, vaultPath(name))
  delete config().vaults[name]
  vaultState(name).localOnly = !cloud
  persist()
  changeListeners.forEach((l) => l())
}

export async function unlock(name: string, password: string, keyFilePath: string | null): Promise<void> {
  await exclusive(async () => {
    const keyFile = keyFilePath ? readFileSync(keyFilePath) : null
    let db: kdbxweb.Kdbx
    try {
      db = await kdbxweb.Kdbx.load(toBuffer(readFileSync(vaultPath(assertName(name)))), makeCredentials(password, keyFile))
    } catch (error) {
      if (error instanceof kdbxweb.KdbxError && error.code === kdbxweb.Consts.ErrorCodes.InvalidKey)
        throw new Error('Senha ou arquivo-chave incorretos')
      throw error
    }
    const state = vaultState(name)
    if (state.editState) db.setLocalEditState(state.editState)
    show(name, db, keyFilePath)
  })
  changeListeners.forEach((l) => l())
}

/** Sem nome, bloqueia todos. */
export function lock(name: string | null = null): void {
  if (name) sessions.delete(name)
  else sessions.clear()
  if (!active || !sessions.has(active)) active = [...sessions.keys()][0] ?? null
}

const isRecycle = (db: kdbxweb.Kdbx, group: kdbxweb.KdbxGroup): boolean =>
  !!db.meta.recycleBinUuid && group.uuid.equals(db.meta.recycleBinUuid)

export function walk(db: kdbxweb.Kdbx, visit: (group: kdbxweb.KdbxGroup, depth: number, recycled: boolean) => void): void {
  const step = (group: kdbxweb.KdbxGroup, depth: number, recycled: boolean): void => {
    const inBin = recycled || isRecycle(db, group)
    visit(group, depth, inBin)
    group.groups.forEach((child) => step(child, depth + 1, inBin))
  }
  step(db.getDefaultGroup(), 0, false)
}

export function findEntry(db: kdbxweb.Kdbx, id: string): { entry: kdbxweb.KdbxEntry; recycled: boolean } {
  let found: { entry: kdbxweb.KdbxEntry; recycled: boolean } | null = null
  walk(db, (group, _depth, recycled) => {
    const entry = group.entries.find((e) => e.uuid.id === id)
    if (entry) found = { entry, recycled }
  })
  if (!found) throw new Error('Entrada não encontrada')
  return found
}

export function entryInfo(entry: kdbxweb.KdbxEntry, recycled: boolean, db = open().db): EntryInfo {
  return {
    id: entry.uuid.id, groupId: entry.parentGroup!.uuid.id, title: text(entry, 'Title'),
    username: text(entry, 'UserName'), url: text(entry, 'URL'), hasTotp: !!text(entry, 'otp'), recycled,
    tags: entry.tags, expired: !!entry.times.expires && !!entry.times.expiryTime && entry.times.expiryTime.getTime() <= Date.now(),
    icon: iconOf(entry, db), urls: entryUrls(entry).slice(1),
    iconId: entry.icon ?? 0, color: entry.bgColor ?? '',
    expiresAt: entry.times.expires && entry.times.expiryTime ? entry.times.expiryTime.getTime() : null
  }
}

export function tree(): Tree {
  const { db, name } = open()
  const groups: GroupInfo[] = []
  const entries: EntryInfo[] = []
  walk(db, (group, depth, recycled) => {
    groups.push({ id: group.uuid.id, name: group.name ?? '', depth, recycle: recycled, icon: group.icon ?? 48 })
    group.entries.forEach((entry) => entries.push(entryInfo(entry, recycled)))
  })
  return { vault: name, defaultUser: db.meta.defaultUser ?? '', groups, entries }
}

export function entryData(id: string, db = open().db): EntryData {
  const { entry } = findEntry(db, id)
  return {
    id, groupId: entry.parentGroup!.uuid.id, title: text(entry, 'Title'), username: text(entry, 'UserName'),
    password: text(entry, 'Password'), url: text(entry, 'URL'), notes: text(entry, 'Notes'), otp: text(entry, 'otp'), recovery: text(entry, RECOVERY), attachments: attachmentsOf(entry), tags: entry.tags,
    expires: entry.times.expires && entry.times.expiryTime ? entry.times.expiryTime.getTime() : null,
    urls: entryUrls(entry).slice(1),
    iconId: entry.customIcon ? null : entry.icon ?? 0, color: entry.bgColor ?? '',
    sequence: entry.autoType.defaultSequence ?? '', autotype: entry.autoType.enabled !== false,
    windows: entry.autoType.items.map((i) => i.window),
    attributes: customNames(entry).filter((n) => !isUrlField(n)).map((name) => ({
      name, value: text(entry, name), protected: typeof entry.fields.get(name) !== 'string'
    }))
  }
}

function group(db: kdbxweb.Kdbx, id: string): kdbxweb.KdbxGroup {
  const found = db.getGroup(new kdbxweb.KdbxUuid(id))
  if (!found) throw new Error('Grupo não encontrado')
  return found
}

/** Campo protegido com nome legível, para aparecer também no KeePassXC. */
const RECOVERY = 'Códigos de recuperação'
const STANDARD = ['Title', 'UserName', 'Password', 'URL', 'Notes', 'otp', RECOVERY]
/** URLs adicionais seguem o padrão do KeePassXC: KP2A_URL, KP2A_URL_1… */
const URL_FIELD = 'KP2A_URL'
const isUrlField = (name: string): boolean => name === URL_FIELD || name.startsWith(`${URL_FIELD}_`)
const customNames = (entry: kdbxweb.KdbxEntry): string[] => [...entry.fields.keys()].filter((name) => !STANDARD.includes(name))

export const entryUrls = (entry: kdbxweb.KdbxEntry): string[] => [
  text(entry, 'URL'),
  ...customNames(entry).filter(isUrlField).sort().map((name) => text(entry, name).replace(/^"(.*)"$/, '$1'))
]

export function writeEntry(db: kdbxweb.Kdbx, data: EntryData): string {
  let entry: kdbxweb.KdbxEntry
  if (data.id) {
    entry = findEntry(db, data.id).entry
    entry.pushHistory()
    if (entry.parentGroup!.uuid.id !== data.groupId) db.move(entry, group(db, data.groupId))
  } else {
    entry = db.createEntry(group(db, data.groupId))
  }
  const secret = (v: string): kdbxweb.ProtectedValue => kdbxweb.ProtectedValue.fromString(v)
  entry.fields.set('Title', data.title)
  entry.fields.set('UserName', data.username)
  entry.fields.set('Password', secret(data.password))
  entry.fields.set('URL', data.url)
  entry.fields.set('Notes', data.notes)
  if (data.otp.trim()) entry.fields.set('otp', secret(data.otp.trim()))
  else entry.fields.delete('otp')
  if (data.recovery.trim()) entry.fields.set(RECOVERY, secret(data.recovery.trim()))
  else entry.fields.delete(RECOVERY)
  for (const name of customNames(entry)) entry.fields.delete(name)
  data.urls.map((u) => u.trim()).filter(Boolean).forEach((u, i) => entry.fields.set(i ? `${URL_FIELD}_${i}` : URL_FIELD, u))
  for (const attribute of data.attributes) {
    const name = attribute.name.trim()
    if (!name) continue
    if (STANDARD.includes(name) || isUrlField(name) || entry.fields.has(name)) throw new Error(`Nome de atributo repetido ou reservado: ${name}`)
    entry.fields.set(name, attribute.protected ? secret(attribute.value) : attribute.value)
  }
  entry.tags = [...new Set(data.tags.map((t) => t.trim()).filter(Boolean))]
  if (data.iconId !== null) {
    entry.icon = data.iconId
    entry.customIcon = undefined
  }
  entry.bgColor = /^#[0-9a-f]{6}$/i.test(data.color) ? data.color : undefined
  entry.autoType.enabled = data.autotype
  entry.autoType.defaultSequence = data.sequence.trim() || undefined
  entry.autoType.items = data.windows.map((w) => w.trim()).filter(Boolean).map((window) => ({
    window, keystrokeSequence: entry.autoType.items.find((i) => i.window === window)?.keystrokeSequence ?? ''
  }))
  entry.times.expires = data.expires !== null
  if (data.expires !== null) entry.times.expiryTime = new Date(data.expires)
  entry.times.update()
  return entry.uuid.id
}

export const saveEntry = (data: EntryData): Promise<string> => mutate((db) => writeEntry(db, data))
/** Fora da lixeira, move para ela; já dentro, apaga de vez. */
export const deleteEntry = (id: string): Promise<void> =>
  mutate((db) => {
    const { entry, recycled } = findEntry(db, id)
    if (recycled) db.move(entry, null)
    else db.remove(entry)
  })
export const addGroup = (parentId: string, name: string): Promise<void> =>
  mutate((db) => { db.createGroup(group(db, parentId), name.trim() || 'Novo grupo') })
export const renameGroup = (id: string, name: string): Promise<void> =>
  mutate((db) => {
    const target = group(db, id)
    target.name = name.trim() || target.name
    target.times.update()
  })
export const deleteGroup = (id: string): Promise<void> =>
  mutate((db) => {
    if (id === db.getDefaultGroup().uuid.id) throw new Error('O grupo raiz não pode ser excluído')
    const target = group(db, id)
    let recycled = false
    walk(db, (g, _depth, inBin) => { if (g === target) recycled = inBin })
    if (recycled) db.move(target, null)
    else db.remove(target)
  })

/** Recarrega o cofre aberto com o conteúdo que veio do GitHub; se a senha mudou lá, bloqueia. */
export async function reloadFrom(name: string, data: ArrayBuffer): Promise<void> {
  const db = sessions.get(name)
  if (!db) return
  try {
    const loaded = await kdbxweb.Kdbx.load(data, db.credentials)
    if (sessions.has(name)) sessions.set(name, loaded)
  } catch {
    lock(name)
  }
}

/** O GitHub recusa arquivos acima de 100 MB; o limite por anexo mantém o cofre sincronizável. */
const MAX_ATTACHMENT = 20 * 1024 * 1024

function bytes(entry: kdbxweb.KdbxEntry, name: string): Uint8Array {
  const binary = entry.binaries.get(name)
  if (!binary) throw new Error('Anexo não encontrado')
  const value = typeof binary === 'object' && 'hash' in binary ? binary.value : binary
  return value instanceof kdbxweb.ProtectedValue ? value.getBinary() : new Uint8Array(value)
}

function attachmentsOf(entry: kdbxweb.KdbxEntry): Attachment[] {
  return [...entry.binaries.keys()].sort().map((name) => ({ name, size: bytes(entry, name).byteLength }))
}

export const attachmentData = (id: string, name: string): Uint8Array => bytes(findEntry(open().db, id).entry, name)

export async function addAttachment(id: string, path: string): Promise<Attachment[]> {
  if (statSync(path).size > MAX_ATTACHMENT) throw new Error('Anexo maior que 20 MB: o GitHub não sincronizaria o cofre')
  const content = toBuffer(readFileSync(path))
  const binary = await open().db.createBinary(content)
  return mutate(() => {
    const { entry } = findEntry(open().db, id)
    const extension = extname(path)
    const stem = basename(path, extension)
    let name = basename(path)
    for (let n = 2; entry.binaries.has(name); n++) name = `${stem} (${n})${extension}`
    entry.pushHistory()
    entry.binaries.set(name, binary)
    entry.times.update()
    return attachmentsOf(entry)
  })
}

export const removeAttachment = (id: string, name: string): Promise<Attachment[]> =>
  mutate((db) => {
    const { entry } = findEntry(db, id)
    entry.pushHistory()
    entry.binaries.delete(name)
    entry.times.update()
    return attachmentsOf(entry)
  })

/** Troca a senha mestra do cofre aberto; o arquivo-chave, se houver, continua o mesmo. */
export async function changePassword(current: string, next: string): Promise<void> {
  if (!next) throw new Error('Digite a nova senha')
  await exclusive(async () => {
    const { db, name } = open()
    const previous = db.credentials.passwordHash
    await verifyPassword(db, current)
    await db.credentials.setPassword(kdbxweb.ProtectedValue.fromString(next))
    db.meta.keyChanged = new Date()
    try {
      await commit()
    } catch (error) {
      db.credentials.passwordHash = previous
      throw error
    }
    // A cópia de segurança ainda abriria com a senha antiga.
    rmSync(`${vaultPath(name)}.bak`, { force: true })
  })
  changeListeners.forEach((l) => l())
}

function iconOf(entry: kdbxweb.KdbxEntry, db: kdbxweb.Kdbx): string | null {
  const data = entry.customIcon && db.meta.customIcons.get(entry.customIcon.id)?.data
  if (!data) return null
  const bytesOfIcon = new Uint8Array(data)
  const type = imageType(bytesOfIcon)
  return type ? `data:${type};base64,${Buffer.from(bytesOfIcon).toString('base64')}` : null
}

export function allTags(): string[] {
  const tags = new Set<string>()
  walk(open().db, (group, _depth, recycled) => {
    if (!recycled) group.entries.forEach((e) => e.tags.forEach((t) => tags.add(t)))
  })
  return [...tags].sort((a, b) => a.localeCompare(b, 'pt-BR'))
}

export const customFields = (id: string): string[] => customNames(findEntry(open().db, id).entry).sort()
export const rawField = (id: string, name: string): string => text(findEntry(open().db, id).entry, name)

/** Altera uma entrada guardando a versão anterior no histórico. */
function change(id: string, apply: (entry: kdbxweb.KdbxEntry) => void): Promise<void> {
  return mutate((db) => {
    const { entry } = findEntry(db, id)
    entry.pushHistory()
    apply(entry)
    entry.times.update()
  })
}

export const toggleTag = (id: string, tag: string): Promise<void> =>
  change(id, (entry) => {
    entry.tags = entry.tags.includes(tag) ? entry.tags.filter((t) => t !== tag) : [...entry.tags, tag]
  })

export const expireEntry = (id: string): Promise<void> =>
  change(id, (entry) => {
    entry.times.expires = true
    entry.times.expiryTime = new Date()
  })

export async function setIcon(id: string, data: Uint8Array): Promise<void> {
  await mutate((db) => {
    const { entry } = findEntry(db, id)
    const uuid = kdbxweb.KdbxUuid.random()
    db.meta.customIcons.set(uuid.id, { data: toBuffer(data), lastModified: new Date() })
    entry.pushHistory()
    entry.customIcon = uuid
    entry.times.update()
  })
}

function copyEntry(db: kdbxweb.Kdbx, source: kdbxweb.KdbxEntry, target: kdbxweb.KdbxGroup): kdbxweb.KdbxEntry {
  const copy = db.createEntry(target)
  copy.fields = new Map(source.fields)
  copy.binaries = new Map(source.binaries)
  copy.tags = [...source.tags]
  copy.icon = source.icon
  copy.customIcon = source.customIcon
  copy.times.expires = source.times.expires
  copy.times.expiryTime = source.times.expiryTime
  return copy
}

export const cloneEntry = (id: string): Promise<string> =>
  mutate((db) => {
    const { entry: source } = findEntry(db, id)
    const copy = copyEntry(db, source, source.parentGroup!)
    copy.fields.set('Title', `${text(source, 'Title')} - Cópia`)
    return copy.uuid.id
  })

function movable(db: kdbxweb.Kdbx, id: string): { target: kdbxweb.KdbxGroup; parent: kdbxweb.KdbxGroup } {
  const target = group(db, id)
  if (!target.parentGroup || isRecycle(db, target)) throw new Error('Este grupo não pode ser movido')
  return { target, parent: target.parentGroup }
}

/** Sobe (-1) ou desce (+1) entre os irmãos. */
export const shiftGroup = (id: string, step: -1 | 1): Promise<void> =>
  mutate((db) => {
    const { target, parent } = movable(db, id)
    const index = parent.groups.indexOf(target) + step
    if (index >= 0 && index < parent.groups.length) db.move(target, parent, index)
  })

export const moveGroup = (id: string, parentId: string): Promise<void> =>
  mutate((db) => {
    const { target } = movable(db, id)
    const destination = group(db, parentId)
    for (let g: kdbxweb.KdbxGroup | undefined = destination; g; g = g.parentGroup)
      if (g === target) throw new Error('Um grupo não pode ir para dentro dele mesmo')
    db.move(target, destination)
  })

export const sortGroups = (id: string, direction: 1 | -1): Promise<void> =>
  mutate((db) => {
    const target = group(db, id)
    // A lixeira fica sempre no fim.
    target.groups.sort((a, b) =>
      Number(isRecycle(db, a)) - Number(isRecycle(db, b)) || direction * (a.name ?? '').localeCompare(b.name ?? '', 'pt-BR'))
    target.times.update()
  })

export const cloneGroup = (id: string): Promise<void> =>
  mutate((db) => {
    const { target, parent } = movable(db, id)
    const clone = (source: kdbxweb.KdbxGroup, into: kdbxweb.KdbxGroup, name: string): void => {
      const created = db.createGroup(into, name)
      created.icon = source.icon
      created.customIcon = source.customIcon
      source.entries.forEach((entry) => copyEntry(db, entry, created))
      source.groups.forEach((child) => clone(child, created, child.name ?? ''))
    }
    clone(target, parent, `${target.name} - Cópia`)
  })

/** Adiciona, troca ou remove o arquivo-chave do cofre aberto. */
export async function changeKeyFile(current: string, keyFile: Uint8Array | null, path: string | null): Promise<void> {
  await exclusive(async () => {
    const { db, name } = open()
    await verifyPassword(db, current)
    const previous = db.credentials.keyFileHash
    await db.credentials.setKeyFile(keyFile ? toBuffer(keyFile) : null)
    db.meta.keyChanged = new Date()
    try {
      await commit(name)
    } catch (error) {
      db.credentials.keyFileHash = previous
      throw error
    }
    if (path) config().keyFiles[name] = path
    else delete config().keyFiles[name]
    persist()
    rmSync(`${vaultPath(name)}.bak`, { force: true })
  })
  changeListeners.forEach((l) => l())
}

export async function verifyPassword(db: kdbxweb.Kdbx, password: string): Promise<void> {
  const given = await makeCredentials(password, null).ready
  const hex = (value: kdbxweb.ProtectedValue | undefined): string => (value ? Buffer.from(value.getBinary()).toString('hex') : '')
  if (hex(given.passwordHash) !== hex(db.credentials.passwordHash)) throw new Error('Senha atual incorreta')
}

/** O arquivo vai para a Lixeira do Windows; o arquivo-chave nunca é tocado. */
export async function removeVault(name: string, keptOnGitHub: boolean, trash: (path: string) => Promise<void>): Promise<void> {
  await exclusive(async () => {
    const path = vaultPath(assertName(name))
    for (const file of [path, `${path}.bak`]) if (existsSync(file)) await trash(file)
    lock(name)
    const cfg = config()
    // Se a cópia do GitHub ficou, marca como removido para a sincronização não trazer de volta.
    if (keptOnGitHub) cfg.vaults[name] = { sha: null, dirty: false, editState: null, localOnly: true, removed: true }
    else delete cfg.vaults[name]
    delete cfg.keyFiles[name]
    if (cfg.lastVault === name) cfg.lastVault = null
    persist()
  })
  changeListeners.forEach((l) => l())
}
