import { existsSync, readFileSync } from 'node:fs'
import { assertPrivate, blobSha, download, GitHubError, listVaultFiles, remove, upload } from './github'
import { kdbxweb, toBuffer } from './kdbx'
import { assertName, config, persist, vaultPath, vaultState, writeAtomic } from './store'
import { dbOf, exclusive, localVaults, reloadFrom } from './vault'
import type { SyncStatus } from '../shared/types'

let status: SyncStatus = { state: 'off', message: 'GitHub não conectado' }
let notify: () => void = () => undefined

export const syncStatus = (): SyncStatus => status
export const onSync = (listener: () => void): void => { notify = listener }

function set(state: SyncStatus['state'], message: string): void {
  status = { state, message }
  notify()
}

async function pull(repo: string, name: string, sha: string): Promise<void> {
  const data = await download(repo, sha)
  // Só substitui a cópia local por algo que tenha a assinatura de um .kdbx.
  if (data.subarray(0, 8).toString('hex') !== '03d9a29a67fb4bb5') throw new Error(`"${name}" no GitHub não é um cofre válido`)
  writeAtomic(vaultPath(name), data, true)
  Object.assign(vaultState(name), { sha, dirty: false, editState: null })
  await reloadFrom(name, toBuffer(data))
  persist()
}

async function push(repo: string, name: string, remoteSha: string | null): Promise<void> {
  const sha = await upload(repo, name, readFileSync(vaultPath(name)), remoteSha)
  Object.assign(vaultState(name), { sha, dirty: false, editState: null })
  dbOf(name)?.removeLocalEditState()
  persist()
}

/** Os dois lados mudaram: junta entrada por entrada no cofre aberto e envia o resultado. */
async function merge(repo: string, name: string, remoteSha: string): Promise<void> {
  const db = dbOf(name)!
  const remote = await kdbxweb.Kdbx.load(toBuffer(await download(repo, remoteSha)), db.credentials)
  db.merge(remote)
  writeAtomic(vaultPath(name), new Uint8Array(await db.save()), true)
  vaultState(name).editState = db.getLocalEditState()
  persist()
  await push(repo, name, remoteSha)
}

/** Devolve um aviso quando o cofre não pôde ser sincronizado agora. */
async function syncVault(repo: string, name: string, remoteSha: string | undefined): Promise<string | null> {
  const state = vaultState(name)
  if (state.localOnly) return null
  const local = existsSync(vaultPath(name))
  if (remoteSha === undefined) {
    if (state.sha && !state.dirty) return `"${name}" foi removido do repositório; a cópia local foi mantida`
    await push(repo, name, null)
  } else if (!local) {
    await pull(repo, name, remoteSha)
  } else if (remoteSha === state.sha) {
    if (state.dirty) await push(repo, name, remoteSha)
  } else if (!state.dirty) {
    await pull(repo, name, remoteSha)
  } else if (!state.sha) {
    return `"${name}" já existe no repositório: renomeie o arquivo local ou o remoto`
  } else if (dbOf(name)) {
    try {
      await merge(repo, name, remoteSha)
    } catch (error) {
      if (error instanceof kdbxweb.KdbxError) return `Não foi possível juntar "${name}": a senha mestra mudou no outro lado?`
      throw error
    }
  } else {
    return `Desbloqueie "${name}" para juntar as alterações`
  }
  return null
}

/** Resumo do conteúdo: dois arquivos com os mesmos itens dão o mesmo texto, apesar de cifrados diferente. */
function fingerprint(db: kdbxweb.Kdbx): string {
  const items: string[] = []
  for (const item of db.getDefaultGroup().allGroupsAndEntries()) {
    const history = 'history' in item ? item.history.length : 0
    items.push([item.uuid.id, item.parentGroup?.uuid.id, item.times.lastModTime?.getTime(), history].join(':'))
  }
  const deleted = db.deletedObjects.map((d) => `-${d.uuid?.id}`)
  return [...items, ...deleted].sort().join('|')
}

/** Junta o cofre com o do segundo repositório e deixa os dois com o mesmo arquivo. Nunca sobrescreve o que não viu. */
async function mirrorVault(repo: string, name: string): Promise<string | null> {
  const state = vaultState(name)
  const { mirror } = state
  if (!mirror || state.localOnly || !existsSync(vaultPath(name))) return null
  const prefix = `Segundo destino de "${name}" (${mirror}): `
  try {
    await assertPrivate(mirror)
    let data: Buffer = readFileSync(vaultPath(name))
    const remoteSha = (await listVaultFiles(mirror)).get(name)
    if (remoteSha === (await blobSha(data))) {
      if (state.mirrorSha !== remoteSha) { state.mirrorSha = remoteSha; persist() }
      return null
    }
    // O outro lado mudou desde a última vez: junta antes de enviar.
    if (remoteSha !== undefined && remoteSha !== state.mirrorSha) {
      const db = dbOf(name)
      if (!db) return `${prefix}desbloqueie o cofre para juntar as alterações`
      const incoming = await download(mirror, remoteSha)
      const remote = await kdbxweb.Kdbx.load(toBuffer(incoming), db.credentials)
      db.merge(remote)
      // Sem nada a mais do lado de cá, fica o arquivo recebido; regravar faria os dois apps se alternarem sem fim.
      const same = fingerprint(db) === fingerprint(remote)
      data = same ? incoming : Buffer.from(await db.save())
      writeAtomic(vaultPath(name), data, true)
      Object.assign(state, { dirty: true, editState: same ? null : db.getLocalEditState() })
      if (same) await reloadFrom(name, toBuffer(data))
      persist()
      await push(repo, name, state.sha)
    }
    state.mirrorSha = await upload(mirror, name, data, remoteSha ?? null)
    persist()
    return null
  } catch (error) {
    if (error instanceof kdbxweb.KdbxError) return `${prefix}não foi possível juntar: a senha mestra ou o cofre é outro`
    if (!(error instanceof GitHubError) && !(error as Error).message.includes('não é privado')) throw error
    return prefix + (error as Error).message
  }
}

function isValidName(name: string): boolean {
  try {
    return assertName(name) === name
  } catch {
    return false
  }
}

export function syncNow(): Promise<void> {
  return exclusive(async () => {
    const repo = config().repo
    if (!repo) return set('off', 'GitHub não conectado')
    set('syncing', 'Sincronizando…')
    try {
      await assertPrivate(repo)
      const remote = await listVaultFiles(repo)
      const names = new Set([...localVaults(), ...remote.keys()])
      const warnings: string[] = []
      for (const name of names) {
        if (!isValidName(name)) continue
        const warning = (await syncVault(repo, name, remote.get(name))) ?? (await mirrorVault(repo, name))
        if (warning) warnings.push(warning)
      }
      if (warnings.length) set('error', warnings.join(' · '))
      else set('idle', `Sincronizado às ${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`)
    } catch (error) {
      if (error instanceof TypeError || (error as Error).name === 'TimeoutError')
        set('offline', 'Sem conexão: o envio fica pendente')
      else if (error instanceof GitHubError && (error.status === 409 || error.status === 422))
        set('error', 'O repositório mudou durante o envio; tentando de novo em instantes')
      else set('error', (error as Error).message)
    }
  })
}

/** Liga ou desliga o envio de um cofre; opcionalmente apaga a cópia que está no GitHub. */
export function setCloud(name: string, enabled: boolean, deleteRemote: boolean): Promise<void> {
  return exclusive(async () => {
    const state = vaultState(assertName(name))
    const repo = config().repo
    if (!enabled && deleteRemote && repo) {
      const sha = (await listVaultFiles(repo)).get(name)
      if (sha) await remove(repo, name, sha)
      Object.assign(state, { sha: null, dirty: true })
    }
    state.localOnly = !enabled
    persist()
    notify()
  })
}

export function disconnect(): void {
  Object.assign(config(), { repo: null, token: null })
  persist()
  set('off', 'GitHub não conectado')
}
