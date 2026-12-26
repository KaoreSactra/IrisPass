/** Regra de domínio: só preenche no próprio host salvo (ou subdomínio dele) e nunca rebaixa https para http. */
export function matchUrl(entryUrl: string, pageUrl: string): boolean {
  if (!entryUrl.trim()) return false
  const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(entryUrl.trim())
  let entry: URL, page: URL
  try {
    entry = new URL(hasScheme ? entryUrl.trim() : `https://${entryUrl.trim()}`)
    page = new URL(pageUrl)
  } catch {
    return false
  }
  if (page.protocol !== 'https:' && page.protocol !== 'http:') return false
  if (page.protocol === 'http:' && entry.protocol !== 'http:') return false
  if (entry.port && entry.port !== page.port) return false
  const host = entry.hostname.replace(/^www\./, '')
  if (!host) return false
  return page.hostname === host || (host.includes('.') && page.hostname.endsWith(`.${host}`))
}
