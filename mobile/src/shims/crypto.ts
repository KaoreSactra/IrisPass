import { Buffer } from 'buffer/'
import { hmac } from '@noble/hashes/hmac.js'
import { sha1 } from '@noble/hashes/legacy.js'
import { sha256, sha512 } from '@noble/hashes/sha2.js'

export function randomInt(max: number): number {
  const limit = 2 ** 32 - (2 ** 32 % max)
  const value = new Uint32Array(1)
  do crypto.getRandomValues(value)
  while (value[0]! >= limit)
  return value[0]! % max
}

export function createHmac(algorithm: string, key: Uint8Array) {
  const hash = { sha1, sha256, sha512 }[algorithm.toLowerCase().replace('-', '') as 'sha1']
  if (!hash) throw new Error(`Algoritmo não suportado: ${algorithm}`)
  const chunks: Uint8Array[] = []
  const api = {
    update(data: Uint8Array) { chunks.push(new Uint8Array(data)); return api },
    digest: () => Buffer.from(hmac(hash, new Uint8Array(key), new Uint8Array(Buffer.concat(chunks as never))))
  }
  return api
}
