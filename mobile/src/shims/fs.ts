// Sistema de arquivos em memória, gravado no IndexedDB. O núcleo do PC usa a API síncrona.
import { Buffer } from 'buffer/'
import { Secure } from '../native'

const files = new Map<string, Uint8Array>()
let db: IDBDatabase
let queue: Promise<void> = Promise.resolve()
let failure: Error | null = null

/** Configuração (tem o token) e arquivos-chave ficam cifrados em disco; os cofres já são. */
const secret = (path: string): boolean => path.includes('irispass.json') || path.startsWith('/data/keys/')

const done = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
const store = (mode: IDBTransactionMode): IDBObjectStore => db.transaction('files', mode).objectStore('files')

export async function initFs(): Promise<void> {
  const open = indexedDB.open('irispass', 1)
  open.onupgradeneeded = () => open.result.createObjectStore('files')
  db = await done(open)
  const [keys, values] = await Promise.all([done(store('readonly').getAllKeys()), done(store('readonly').getAll())])
  for (const [i, key] of keys.entries()) {
    const path = String(key)
    const value = values[i] as Uint8Array | string
    files.set(path, typeof value === 'string' ? Buffer.from((await Secure.decrypt({ data: value })).data, 'base64') : value)
  }
}

function save(path: string): void {
  queue = queue.then(async () => {
    const data = files.get(path)
    if (!data) return void (await done(store('readwrite').delete(path)))
    const value = secret(path) ? (await Secure.encrypt({ data: Buffer.from(data).toString('base64') })).data : data
    await done(store('readwrite').put(value, path))
  }).catch((error: Error) => { failure = error })
}

/** Espera as gravações pendentes; falha se alguma não chegou ao disco. */
export async function flush(): Promise<void> {
  await queue
  const error = failure
  failure = null
  if (error) throw new Error(`Não foi possível gravar no aparelho: ${error.message}`)
}

function get(path: string): Uint8Array {
  const data = files.get(path)
  if (!data) throw new Error(`Arquivo não encontrado: ${path}`)
  return data
}

export const existsSync = (path: string): boolean => files.has(path) || [...files.keys()].some((k) => k.startsWith(`${path}/`))
export function readFileSync(path: string, encoding?: 'utf8'): any {
  const data = Buffer.from(get(path))
  return encoding ? data.toString(encoding) : data
}
export function writeFileSync(path: string, data: string | Uint8Array): void {
  files.set(path, typeof data === 'string' ? new Uint8Array(Buffer.from(data, 'utf8')) : new Uint8Array(data))
  save(path)
}
export function copyFileSync(from: string, to: string): void { writeFileSync(to, get(from)) }
export function renameSync(from: string, to: string): void {
  files.set(to, get(from))
  files.delete(from)
  save(to)
  save(from)
}
export function rmSync(path: string): void {
  files.delete(path)
  save(path)
}
export function mkdirSync(): void {}
export const readdirSync = (path: string): string[] =>
  [...files.keys()].filter((k) => k.startsWith(`${path}/`)).map((k) => k.slice(path.length + 1)).filter((k) => !k.includes('/'))
export const statSync = (path: string): { size: number } => ({ size: get(path).length })
