/** CSV no padrão RFC 4180: campos entre aspas podem ter vírgula e quebra de linha. */
export function parseCsv(source: string): string[][] {
  const rows: string[][] = []
  let row: string[] = [], field = '', quoted = false
  const text = source.replace(/^\uFEFF/, '')
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!
    if (quoted) {
      if (c !== '"') field += c
      else if (text[i + 1] === '"') { field += '"'; i++ }
      else quoted = false
    } else if (c === '"') quoted = true
    else if (c === ',') { row.push(field); field = '' }
    else if (c === '\n') { row.push(field); rows.push(row); row = []; field = '' }
    else if (c !== '\r') field += c
  }
  if (field || row.length) rows.push([...row, field])
  return rows.filter((r) => r.some((f) => f !== ''))
}

export const toCsv = (rows: string[][]): string =>
  rows.map((r) => r.map((f) => `"${f.replaceAll('"', '""')}"`).join(',')).join('\r\n') + '\r\n'

export interface CsvEntry { group: string; title: string; username: string; password: string; url: string; notes: string; otp: string }

/** Nomes de coluna usados pelo KeePassXC, Chrome/Edge, Firefox e Bitwarden. */
const ALIASES: Record<keyof CsvEntry, string[]> = {
  group: ['group', 'folder', 'grupo'],
  title: ['title', 'name', 'título', 'titulo'],
  username: ['username', 'login_username', 'user', 'usuário', 'usuario'],
  password: ['password', 'login_password', 'senha'],
  url: ['url', 'login_uri', 'website', 'site'],
  notes: ['notes', 'note', 'notas'],
  otp: ['totp', 'login_totp', 'otp', 'otpauth']
}

export function readEntries(source: string): CsvEntry[] {
  const [header, ...rows] = parseCsv(source)
  const names = (header ?? []).map((h) => h.trim().toLowerCase())
  const column = (key: keyof CsvEntry): number => names.findIndex((n) => ALIASES[key].includes(n))
  if (column('password') < 0) throw new Error('O CSV precisa de uma linha de cabeçalho com a coluna password ou senha')
  const keys = Object.keys(ALIASES) as (keyof CsvEntry)[]
  return rows.map((row) => Object.fromEntries(keys.map((k) => [k, row[column(k)] ?? ''])) as unknown as CsvEntry)
}
