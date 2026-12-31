import { randomInt } from "node:crypto"
import QRCode from "qrcode"
import list from "./wordlist.txt?raw"
import type { GenOptions, PhraseOptions } from "../shared/types"

/** Lista "large" da EFF (CC BY 3.0): cerca de 7.770 palavras em inglês, perto de 12,9 bits cada. */
const WORDS = list.split(/\r?\n/).filter(Boolean)
const SIMILAR = /[Il1O0o|]/g

export function generate({
  length,
  excludeSimilar,
  symbolSet,
  ...sets
}: GenOptions): string {
  const pools = [
    sets.upper && "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
    sets.lower && "abcdefghijklmnopqrstuvwxyz",
    sets.digits && "0123456789",
    sets.symbols && symbolSet.replace(/\s/g, ""),
  ]
    .filter((p): p is string => !!p)
    .map((p) => (excludeSimilar ? p.replace(SIMILAR, "") : p))
    .filter(Boolean)
  if (!pools.length) throw new Error("Escolha ao menos um tipo de caractere")
  const size = Math.min(128, Math.max(pools.length, Math.floor(length) || 20))
  const all = pools.join("")
  const chars = pools.map((p) => p[randomInt(p.length)]!)
  while (chars.length < size) chars.push(all[randomInt(all.length)]!)
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    ;[chars[i], chars[j]] = [chars[j]!, chars[i]!]
  }
  return chars.join("")
}

export function passphrase({
  words,
  separator,
  capitalize,
  number,
}: PhraseOptions): string {
  const count = Math.min(20, Math.max(3, Math.floor(words) || 6))
  const parts = Array.from({ length: count }, () => {
    const word = WORDS[randomInt(WORDS.length)]!
    return capitalize ? word[0]!.toUpperCase() + word.slice(1) : word
  })
  if (number) parts[randomInt(parts.length)] += String(randomInt(10))
  return parts.join(separator.slice(0, 3))
}

/** Aceita a URI otpauth:// guardada ou monta uma a partir da chave base32. */
export function totpQr(
  secret: string,
  title: string,
  username: string,
): Promise<string> {
  const source = secret.trim()
  if (!source) throw new Error("A entrada não tem TOTP")
  const label = encodeURIComponent(`${title || "Iris-Pass"}:${username}`)
  const uri = source.startsWith("otpauth://")
    ? source
    : `otpauth://totp/${label}?secret=${encodeURIComponent(source.replace(/\s/g, ""))}&issuer=${encodeURIComponent(title || "Iris-Pass")}`
  return QRCode.toDataURL(uri, { width: 260, margin: 2 })
}
