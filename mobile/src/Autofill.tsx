import { useCallback, useState } from 'react'
import * as vault from '../../src/main/vault'
import { config } from '../../src/main/store'
import { matchUrl } from '../../src/shared/url'
import { Avatar } from '../../src/renderer/src/Avatar'
import { Backdrop } from '../../src/renderer/src/Backdrop'
import { Secure } from './native'
import { Unlock } from './Unlock'
import type { Run } from './App'

const fold = (text: string): string => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** Tela aberta pelo preenchimento automático: desbloqueia, escolhe a conta e devolve ao login. */
export function Autofill({ url, app }: { url: string; app: string }) {
  const [, setVersion] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')

  const run: Run = useCallback(async (task) => {
    setError('')
    setBusy(true)
    try {
      await task()
    } catch (reason) {
      setError((reason as Error).message)
    } finally {
      setBusy(false)
      setVersion((v) => v + 1)
    }
  }, [])

  const theme = config().theme
  document.documentElement.dataset.theme = theme
  const target = url ? new URL(url).hostname : app

  const list = () => {
    const tree = vault.tree()
    const recycled = new Set(tree.groups.filter((g) => g.recycle).map((g) => g.id))
    // Em apps não há domínio: sugere pelo endereço androidapp:// ou pelo nome no pacote.
    const parts = app.split('.').slice(1)
    const suggested = new Set(tree.entries.filter((e) => {
      const data = vault.entryData(e.id)
      const urls = [data.url, ...data.urls]
      if (url) return urls.some((u) => matchUrl(u, url))
      return urls.includes(`androidapp://${app}`) || parts.includes(fold(e.title).replace(/[^a-z0-9]/g, ''))
    }).map((e) => e.id))
    const words = fold(query).split(/\s+/).filter(Boolean)
    const entries = tree.entries
      .filter((e) => !recycled.has(e.groupId))
      .filter((e) => (words.length ? words.every((w) => fold(`${e.title} ${e.username} ${e.url}`).includes(w)) : suggested.has(e.id)))
      .sort((a, b) => Number(suggested.has(b.id)) - Number(suggested.has(a.id)) || a.title.localeCompare(b.title, 'pt-BR'))

    const choose = (id: string, title: string): void => {
      if (!suggested.has(id) && !confirm(`"${title}" não está salva para ${target}. Preencher mesmo assim?`)) return
      void run(async () => {
        const data = vault.entryData(id)
        await Secure.autofillFill({ username: data.username, password: data.password })
      })
    }

    return (
      <div className="screen">
        <header className="m-bar">
          <button onClick={() => void Secure.autofillCancel()}>Cancelar</button>
          <button onClick={() => void run(() => vault.lock())}>Outro cofre</button>
        </header>
        <p className="muted small">Preencher em {target}</p>
        <div className="m-field"><input type="search" aria-label="Buscar" placeholder="Buscar em todas as contas" value={query} onChange={(e) => setQuery(e.target.value)} /></div>
        {entries.length === 0 && <p className="muted m-empty">{query ? 'Nada encontrado.' : 'Nenhuma conta salva para este login. Use a busca.'}</p>}
        <ul>
          {entries.map((e) => (
            <li key={e.id} className="m-card m-row">
              <button className="entry m-open" onClick={() => choose(e.id, e.title)}>
                <Avatar title={e.title} image={e.icon} icon={e.iconId} />
                <span><strong>{e.title || '(sem título)'}</strong><small className="muted">{e.username}</small></span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    )
  }

  return (
    <>
      <Backdrop theme={theme} />
      {vault.unlockedName() ? list() : <Unlock run={run} busy={busy} autofill />}
      {error && <p className="m-toast error" role="alert" onClick={() => setError('')}>{error}</p>}
    </>
  )
}
