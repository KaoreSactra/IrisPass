const wildcard = (pattern: string): RegExp =>
  new RegExp(`^${pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replaceAll('*', '.*')}$`, 'i')

/** A janela combina com a entrada por associação (com *), pelo título da entrada ou pelo host do site. */
export function matchesWindow(window: string, title: string, url: string, patterns: string[]): boolean {
  const current = window.toLowerCase()
  if (!current) return false
  if (patterns.some((p) => p && wildcard(p).test(window))) return true
  if (title.trim().length >= 3 && current.includes(title.trim().toLowerCase())) return true
  try {
    const host = new URL(url.includes('://') ? url : `https://${url}`).hostname.replace(/^www\./, '')
    return host.length >= 4 && current.includes(host)
  } catch {
    return false
  }
}
