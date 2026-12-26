import { net } from 'electron'

const LIMIT = 200 * 1024

export function imageType(data: Uint8Array): string | null {
  const head = Buffer.from(data.subarray(0, 4)).toString('hex')
  if (head === '89504e47') return 'image/png'
  if (head === '00000100') return 'image/x-icon'
  if (head === '47494638') return 'image/gif'
  if (head.startsWith('ffd8ff')) return 'image/jpeg'
  return null
}

async function get(url: string): Promise<Uint8Array | null> {
  try {
    const response = await net.fetch(url, { signal: AbortSignal.timeout(10000), credentials: 'omit' })
    if (!response.ok || !response.body) return null
    const reader = response.body.getReader()
    const chunks: Uint8Array[] = []
    let size = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return Buffer.concat(chunks)
      size += value.length
      // Um site não deve conseguir encher a memória do app.
      if (size > 4 * LIMIT) {
        await reader.cancel()
        return null
      }
      chunks.push(value)
    }
  } catch {
    return null
  }
}

/** Busca o ícone direto no site salvo, sem passar por serviço de terceiros. */
export async function fetchFavicon(site: URL): Promise<Uint8Array> {
  try {
    return await fromSite(site)
  } catch (error) {
    // login.exemplo.com costuma não ter ícone próprio: tenta o domínio acima.
    const labels = site.hostname.split('.')
    if (labels.length <= 2 || /^[\d.]+$/.test(site.hostname)) throw error
    const parent = new URL(site.href)
    parent.hostname = labels.slice(1).join('.')
    return fetchFavicon(parent)
  }
}

async function fromSite(site: URL): Promise<Uint8Array> {
  const valid = (data: Uint8Array | null): data is Uint8Array => !!data && data.length <= LIMIT && !!imageType(data)
  const direct = await get(`${site.origin}/favicon.ico`)
  if (valid(direct)) return direct
  const page = await get(site.origin)
  if (page) {
    const links = Buffer.from(page).toString('utf8').match(/<link[^>]+rel=["'][^"']*icon[^"']*["'][^>]*>/gi) ?? []
    for (const link of links) {
      const href = /href=["']([^"']+)["']/i.exec(link)?.[1]
      if (!href) continue
      const target = new URL(href, site.origin)
      if (target.protocol !== 'https:' && target.protocol !== 'http:') continue
      const icon = await get(target.href)
      if (valid(icon)) return icon
    }
  }
  throw new Error('O site não tem um ícone em formato aceito')
}
