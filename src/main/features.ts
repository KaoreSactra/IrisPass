import { readFileSync } from 'node:fs'
import { basename, extname } from 'node:path'
import { readEntries, toCsv } from './csv'
import { fetchFavicon } from './favicon'
import { kdbxweb, makeCredentials, text, toBuffer } from './kdbx'
import { config, persist, vaultState } from './store'
import { currentDb, findEntry, mutate, unlockedName, walk, writeEntry } from './vault'
import { strength } from '../shared/strength'
import type { HealthItem, HistoryItem, VaultSettings } from '../shared/types'

function db(): kdbxweb.Kdbx {
  const current = currentDb()
  if (!current) throw new Error('Cofre bloqueado')
  return current
}

export function siteOf(url: string): URL {
  const value = url.trim()
  if (!value) throw new Error('A entrada não tem site')
  const site = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`)
  if (site.protocol !== 'https:' && site.protocol !== 'http:') throw new Error('Só abro endereços http ou https')
  return site
}

export function history(id: string): HistoryItem[] {
  return findEntry(db(), id).entry.history
    .map((old, index) => ({
      index, date: old.times.lastModTime?.getTime() ?? 0, title: text(old, 'Title'), username: text(old, 'UserName'), url: text(old, 'URL')
    }))
    .reverse()
}

export const restoreHistory = (id: string, index: number): Promise<void> =>
  mutate((current) => {
    const { entry } = findEntry(current, id)
    const old = entry.history[index]
    if (!old) throw new Error('Versão não encontrada')
    const fields = new Map(old.fields), binaries = new Map(old.binaries), tags = [...old.tags]
    entry.pushHistory()
    entry.fields = fields
    entry.binaries = binaries
    entry.tags = tags
    entry.times.update()
  })

/** Tira da lixeira, voltando ao grupo de origem quando ele ainda existe. */
export const restoreEntry = (id: string): Promise<void> =>
  mutate((current) => {
    const { entry, recycled } = findEntry(current, id)
    if (!recycled) throw new Error('A entrada não está na lixeira')
    let target = current.getDefaultGroup()
    walk(current, (group, _depth, inBin) => {
      if (!inBin && entry.previousParentGroup && group.uuid.equals(entry.previousParentGroup)) target = group
    })
    current.move(entry, target)
  })

export const emptyRecycleBin = (): Promise<void> =>
  mutate((current) => {
    const uuid = current.meta.recycleBinUuid
    const bin = uuid && current.getGroup(uuid)
    if (!bin) return
    for (const entry of [...bin.entries]) current.move(entry, null)
    for (const group of [...bin.groups]) current.move(group, null)
  })

/** Baixa o ícone das entradas do grupo (e subgrupos) que ainda não têm um. */
export async function downloadGroupFavicons(groupId: string): Promise<{ done: number; failed: number }> {
  const root = db().getGroup(new kdbxweb.KdbxUuid(groupId))
  if (!root) throw new Error('Grupo não encontrado')
  const pending = [...root.allEntries()].filter((e) => !e.customIcon && text(e, 'URL'))
  const icons = new Map<string, Uint8Array>()
  const hosts = new Map<string, Promise<Uint8Array>>()
  let failed = 0
  for (let i = 0; i < pending.length; i += 6) {
    await Promise.all(pending.slice(i, i + 6).map(async (entry) => {
      try {
        const site = siteOf(text(entry, 'URL'))
        if (!hosts.has(site.origin)) hosts.set(site.origin, fetchFavicon(site))
        icons.set(entry.uuid.id, await hosts.get(site.origin)!)
      } catch {
        failed++
      }
    }))
  }
  if (icons.size) await mutate((current) => {
    for (const [id, data] of icons) {
      const { entry } = findEntry(current, id)
      const uuid = kdbxweb.KdbxUuid.random()
      current.meta.customIcons.set(uuid.id, { data: toBuffer(data), lastModified: new Date() })
      entry.customIcon = uuid
      entry.times.update()
    }
  })
  return { done: icons.size, failed }
}

export function health(): HealthItem[] {
  const all: { entry: kdbxweb.KdbxEntry; password: string }[] = []
  walk(db(), (group, _depth, recycled) => {
    if (!recycled) group.entries.forEach((entry) => all.push({ entry, password: text(entry, 'Password') }))
  })
  const uses = new Map<string, number>()
  all.forEach(({ password }) => { if (password) uses.set(password, (uses.get(password) ?? 0) + 1) })
  return all.flatMap(({ entry, password }) => {
    const problems: string[] = []
    if (!password) problems.push('sem senha')
    else {
      if (strength(password).level === 1) problems.push('senha fraca')
      if (uses.get(password)! > 1) problems.push(`repetida em ${uses.get(password)} entradas`)
    }
    if (entry.times.expires && entry.times.expiryTime && entry.times.expiryTime.getTime() <= Date.now()) problems.push('expirada')
    return problems.length ? [{ id: entry.uuid.id, title: text(entry, 'Title'), username: text(entry, 'UserName'), problems }] : []
  })
}

export function exportCsv(): string {
  const rows = [['Group', 'Title', 'Username', 'Password', 'URL', 'Notes', 'TOTP']]
  walk(db(), (group, _depth, recycled) => {
    if (recycled) return
    const names: string[] = []
    for (let g: kdbxweb.KdbxGroup | undefined = group; g?.parentGroup; g = g.parentGroup) names.unshift(g.name ?? '')
    group.entries.forEach((e) => rows.push([names.join('/'), ...['Title', 'UserName', 'Password', 'URL', 'Notes', 'otp'].map((f) => text(e, f))]))
  })
  return toCsv(rows)
}

/** Tudo entra no grupo "Importado", mantendo os subgrupos do arquivo. */
export async function importCsv(source: string): Promise<number> {
  const entries = readEntries(source)
  await mutate((current) => {
    const child = (parent: kdbxweb.KdbxGroup, name: string): kdbxweb.KdbxGroup =>
      parent.groups.find((g) => g.name === name) ?? current.createGroup(parent, name)
    const imported = child(current.getDefaultGroup(), 'Importado')
    for (const item of entries) {
      const target = item.group.split('/').filter((p) => p && p !== 'Root').reduce(child, imported)
      let title = item.title
      if (!title) try { title = siteOf(item.url).hostname } catch { title = item.username }
      writeEntry(current, {
        id: null, groupId: target.uuid.id, title, username: item.username, password: item.password, url: item.url,
        notes: item.notes, otp: item.otp, recovery: '', urls: [], attributes: [], attachments: [], tags: [], expires: null, iconId: null, color: '', sequence: '', autotype: true, windows: []
      })
    }
  })
  return entries.length
}

/** Cópia do mesmo cofre: junta pelo histórico. Banco diferente: importa o que ainda não existe. */
export async function mergeFile(path: string, password: string, keyFile: string | null): Promise<string> {
  let other: kdbxweb.Kdbx
  try {
    other = await kdbxweb.Kdbx.load(toBuffer(readFileSync(path)), makeCredentials(password, keyFile ? readFileSync(keyFile) : null))
  } catch (error) {
    if (error instanceof kdbxweb.KdbxError && error.code === kdbxweb.Consts.ErrorCodes.InvalidKey)
      throw new Error('Senha ou arquivo-chave incorretos para o outro arquivo')
    throw error
  }
  return mutate((current) => {
    if (current.getDefaultGroup().uuid.equals(other.getDefaultGroup().uuid)) {
      current.merge(other)
      return 'Cofres mesclados. Ficou a versão mais recente de cada entrada.'
    }
    const child = (parent: kdbxweb.KdbxGroup, name: string): kdbxweb.KdbxGroup =>
      parent.groups.find((g) => g.name === name) ?? current.createGroup(parent, name)
    const signature = (e: kdbxweb.KdbxEntry): string => JSON.stringify(['Title', 'UserName', 'Password', 'URL'].map((f) => text(e, f)))
    const known = new Set<string>()
    walk(current, (group, _depth, recycled) => { if (!recycled) group.entries.forEach((e) => known.add(signature(e))) })
    const destination = child(current.getDefaultGroup(), `Mesclado de ${basename(path, extname(path))}`)
    let added = 0, skipped = 0
    walk(other, (group, _depth, recycled) => {
      if (recycled) return
      const names: string[] = []
      for (let g: kdbxweb.KdbxGroup | undefined = group; g?.parentGroup; g = g.parentGroup) names.unshift(g.name ?? '')
      for (const entry of group.entries) {
        if (known.has(signature(entry))) { skipped++; continue }
        current.importEntry(entry, names.reduce(child, destination), other)
        added++
      }
    })
    return `${added} entradas importadas em "${destination.name}"; ${skipped} já existiam.`
  })
}

export const moveEntries = (ids: string[], groupId: string): Promise<void> =>
  mutate((current) => {
    const target = current.getGroup(new kdbxweb.KdbxUuid(groupId))
    if (!target) throw new Error('Grupo não encontrado')
    for (const id of ids) {
      const { entry } = findEntry(current, id)
      if (entry.parentGroup !== target) current.move(entry, target)
    }
  })

/** Fora da lixeira vão para ela; já dentro (ou com a lixeira desligada), são apagadas. */
export const deleteEntries = (ids: string[]): Promise<void> =>
  mutate((current) => {
    for (const id of ids) {
      const { entry, recycled } = findEntry(current, id)
      if (recycled) current.move(entry, null)
      else current.remove(entry)
    }
  })

export const tagEntries = (ids: string[], tag: string): Promise<void> =>
  mutate((current) => {
    for (const id of ids) {
      const { entry } = findEntry(current, id)
      if (entry.tags.includes(tag)) continue
      entry.pushHistory()
      entry.tags = [...entry.tags, tag]
      entry.times.update()
    }
  })

export function vaultSettings(): VaultSettings {
  const { meta } = db()
  return {
    mirror: vaultState(unlockedName()!).mirror ?? '',
    name: meta.name ?? '', defaultUser: meta.defaultUser ?? '',
    historyMax: meta.historyMaxItems ?? 10, recycleBin: meta.recycleBinEnabled !== false
  }
}

export async function saveVaultSettings(settings: VaultSettings): Promise<void> {
  const mirror = settings.mirror.trim()
  if (mirror && !/^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/.test(mirror))
    throw new Error('Segundo destino inválido: use dono/repositório')
  if (mirror && mirror.toLowerCase() === config().repo?.toLowerCase())
    throw new Error('O segundo destino precisa ser outro repositório')
  const name = unlockedName()!
  await mutate(({ meta }) => {
    meta.name = settings.name.trim()
    meta.defaultUser = settings.defaultUser.trim()
    meta.historyMaxItems = Math.min(100, Math.max(0, Math.floor(settings.historyMax) || 0))
    meta.recycleBinEnabled = !!settings.recycleBin
  })
  vaultState(name).mirror = mirror || undefined
  persist()
}
