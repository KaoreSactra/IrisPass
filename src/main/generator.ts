import { randomInt } from 'node:crypto'
import QRCode from 'qrcode'
import list from './wordlist.txt?raw'
import type { PhraseOptions } from '../shared/types'

/** Lista "large" da EFF (CC BY 3.0): cerca de 7.770 palavras em inglês, cerca de 12,9 bits cada. */
const WORDS = list.split(/\r?\n/).filter(Boolean)

export function passphrase({ words, separator, capitalize, number }: PhraseOptions): string {
  const count = Math.min(20, Math.max(3, Math.floor(words) || 6))
  const parts = Array.from({ length: count }, () => {
    const word = WORDS[randomInt(WORDS.length)]!
    return capitalize ? word[0]!.toUpperCase() + word.slice(1) : word
  })
  if (number) parts[randomInt(parts.length)] += String(randomInt(10))
  return parts.join(separator.slice(0, 3))
}

/** Aceita a URI otpauth:// guardada ou monta uma a partir da chave base32. */
export function totpQr(secret: string, title: string, username: string): Promise<string> {
  const source = secret.trim()
  if (!source) throw new Error('A entrada não tem TOTP')
  const label = encodeURIComponent(`${title || 'IrisPass'}:${username}`)
  const uri = source.startsWith('otpauth://')
    ? source
    : `otpauth://totp/${label}?secret=${encodeURIComponent(source.replace(/\s/g, ''))}&issuer=${encodeURIComponent(title || 'IrisPass')}`
  return QRCode.toDataURL(uri, { width: 260, margin: 2 })
}
