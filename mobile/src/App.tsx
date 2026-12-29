import { useCallback, useEffect, useRef, useState } from 'react'
import * as vault from '../../src/main/vault'
import { config } from '../../src/main/store'
import { onSync, syncNow, syncStatus } from '../../src/main/sync'
import type { EntryData } from '../../src/shared/types'
import { Setup } from './Setup'
import { Unlock } from './Unlock'
import { List } from './List'
import { Detail } from './Detail'
import { Edit } from './Edit'
import { Options } from './Options'
import { Backdrop } from '../../src/renderer/src/Backdrop'
import { findUpdate, install, type Update } from './update'

export type Page =
  | { name: 'list' }
  | { name: 'options' }
  | { name: 'detail'; id: string }
  | { name: 'edit'; data: EntryData }

/** Executa uma ação e mostra o erro dela, se houver. */
export type Run = (task: () => unknown) => Promise<void>
export type Notify = (message: string) => void

export function App() {
  const [, setVersion] = useState(0)
  const [page, setPage] = useState<Page>({ name: 'list' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [update, setUpdate] = useState<Update | null>(null)
  const refresh = useCallback(() => setVersion((v) => v + 1), [])
  const activity = useRef(Date.now())

  const run: Run = useCallback(async (task) => {
    setError('')
    setBusy(true)
    try {
      await task()
    } catch (reason) {
      setError((reason as Error).message)
    } finally {
      setBusy(false)
      refresh()
    }
  }, [refresh])

  // O botão voltar do Android volta uma página.
  const go = useCallback((next: Page) => {
    setError('')
    if (next.name === 'list') history.back()
    else {
      history.pushState(null, '')
      setPage(next)
    }
  }, [])

  useEffect(() => {
    const back = (): void => setPage({ name: 'list' })
    addEventListener('popstate', back)
    onSync(refresh)
    vault.onVaultChange(refresh)
    void syncNow()
    const sync = setInterval(() => { if (!document.hidden) void syncNow() }, 60_000)

    // Inatividade, inclusive com o app em segundo plano, bloqueia todos os cofres.
    const expired = (): boolean => Date.now() - activity.current >= config().idleMinutes * 60_000
    const check = (): void => {
      if (expired() && vault.unlockedName()) {
        vault.lock()
        setPage({ name: 'list' })
        refresh()
      }
    }
    const touch = (): void => {
      check()
      activity.current = Date.now()
    }
    const visible = (): void => {
      if (document.hidden) return
      check()
      void syncNow()
    }
    addEventListener('pointerdown', touch, true)
    addEventListener('keydown', touch, true)
    document.addEventListener('visibilitychange', visible)
    const idle = setInterval(check, 5_000)
    return () => {
      clearInterval(sync)
      clearInterval(idle)
      removeEventListener('popstate', back)
      removeEventListener('pointerdown', touch, true)
      removeEventListener('keydown', touch, true)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [refresh])

  useEffect(() => {
    if (!note) return
    const timer = setTimeout(() => setNote(''), 2600)
    return () => clearTimeout(timer)
  }, [note])

  // Procura versão nova uma vez por abertura, depois de conectado.
  const connected = !!config().repo
  useEffect(() => {
    if (connected) void findUpdate().then(setUpdate, () => undefined)
  }, [connected])

  const theme = config().theme
  useEffect(() => { document.documentElement.dataset.theme = theme }, [theme])

  const props = { run, go, busy, notify: setNote }
  const screen = !config().repo ? <Setup {...props} />
    : !vault.unlockedName() ? <Unlock {...props} />
    : page.name === 'detail' ? <Detail key={page.id} id={page.id} {...props} />
    : page.name === 'edit' ? <Edit key={page.data.id ?? 'new'} initial={page.data} {...props} />
    : page.name === 'options' ? <Options {...props} />
    : <List {...props} />

  const status = syncStatus()
  return (
    <>
      <Backdrop theme={theme} />
      {screen}
      {update && page.name !== 'edit' && (
        <button className="primary m-update" disabled={busy} onClick={() => void run(() => install(update))}>
          {busy ? 'Baixando…' : `Atualizar para ${update.version}`}
        </button>
      )}
      {note && <p className="m-toast" role="status">{note}</p>}
      {(error || status.state === 'error') && <p className="m-toast error" role="alert" onClick={() => setError('')}>{error || status.message}</p>}
    </>
  )
}
