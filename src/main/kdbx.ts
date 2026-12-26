import * as kdbxweb from 'kdbxweb'
import { argon2d, argon2id } from 'hash-wasm'

kdbxweb.CryptoEngine.setArgon2Impl(async (password, salt, memory, iterations, length, parallelism, type) => {
  const hash = type === 0 ? argon2d : argon2id
  const result = await hash({
    password: new Uint8Array(password), salt: new Uint8Array(salt),
    memorySize: memory, iterations, hashLength: length, parallelism, outputType: 'binary'
  })
  return new Uint8Array(result).buffer
})

export const toBuffer = (data: Uint8Array): ArrayBuffer => new Uint8Array(data).buffer

export function makeCredentials(password: string, keyFile: Uint8Array | null): kdbxweb.Credentials {
  return new kdbxweb.Credentials(password ? kdbxweb.ProtectedValue.fromString(password) : null, keyFile ? toBuffer(keyFile) : null)
}

export function createDb(name: string, credentials: kdbxweb.Credentials): kdbxweb.Kdbx {
  const db = kdbxweb.Kdbx.create(credentials, name)
  db.setKdf(kdbxweb.Consts.KdfId.Argon2id)
  const params = db.header.kdfParameters!
  const { UInt32, UInt64 } = kdbxweb.VarDictionary.ValueType
  params.set('M', UInt64, kdbxweb.Int64.from(64 * 1024 * 1024))
  params.set('I', UInt64, kdbxweb.Int64.from(4))
  params.set('P', UInt32, 2)
  return db
}

export function text(entry: kdbxweb.KdbxEntry, field: string): string {
  const value = entry.fields.get(field)
  if (value === undefined) return ''
  return typeof value === 'string' ? value : value.getText()
}

export { kdbxweb }
