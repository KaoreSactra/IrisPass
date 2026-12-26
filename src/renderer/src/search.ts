import type { EntryInfo } from '../../shared/types'

export const SOON = 14 * 24 * 60 * 60 * 1000
export const expiring = (e: EntryInfo): boolean => e.expiresAt !== null && e.expiresAt < Date.now() + SOON

/** Todos os termos precisam bater. Filtros: titulo: user: url: tag: is:expirada is:vencendo */
export function matches(entry: EntryInfo, query: string): boolean {
  const fields: Record<string, string> = {
    titulo: entry.title, title: entry.title, user: entry.username, url: [entry.url, ...entry.urls].join(' '), tag: entry.tags.join(' ')
  }
  return query.toLowerCase().split(/\s+/).filter(Boolean).every((term) => {
    if (term === 'is:expirada' || term === 'is:expired') return entry.expired
    if (term === 'is:vencendo') return expiring(entry)
    const [, key, value] = /^(\w+):(.*)$/.exec(term) ?? []
    if (key && Object.hasOwn(fields, key)) return fields[key]!.toLowerCase().includes(value!)
    return Object.values(fields).some((f) => f.toLowerCase().includes(term))
  })
}
