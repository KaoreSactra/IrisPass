import { createHmac } from 'node:crypto'
import type { Totp } from '../shared/types'

function base32(input: string): Buffer {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  let bits = 0, value = 0
  const out: number[] = []
  for (const char of input.toUpperCase().replace(/[\s=-]/g, '')) {
    const index = alphabet.indexOf(char)
    if (index < 0) throw new Error('Chave TOTP inválida')
    value = (value << 5) | index
    bits += 5
    if (bits >= 8) {
      bits -= 8
      out.push((value >>> bits) & 0xff)
    }
  }
  return Buffer.from(out)
}

/** Aceita URI otpauth:// (formato do KeePassXC) ou a chave base32 pura. */
export function totp(source: string, now = Date.now()): Totp | null {
  if (!source.trim()) return null
  try {
    let secret = source, digits = 6, period = 30, algorithm = 'sha1'
    if (source.startsWith('otpauth://')) {
      const params = new URL(source).searchParams
      secret = params.get('secret') ?? ''
      digits = Number(params.get('digits') ?? 6)
      period = Number(params.get('period') ?? 30)
      algorithm = (params.get('algorithm') ?? 'SHA1').toLowerCase()
    }
    const key = base32(secret)
    if (!key.length || !(digits >= 6 && digits <= 10) || !(period > 0)) return null
    const seconds = Math.floor(now / 1000)
    const counter = Buffer.alloc(8)
    counter.writeBigUInt64BE(BigInt(Math.floor(seconds / period)))
    const hmac = createHmac(algorithm, key).update(counter).digest()
    const offset = hmac[hmac.length - 1]! & 0x0f
    const number = (hmac.readUInt32BE(offset) & 0x7fffffff) % 10 ** digits
    return { code: String(number).padStart(digits, '0'), remaining: period - (seconds % period) }
  } catch {
    return null
  }
}
