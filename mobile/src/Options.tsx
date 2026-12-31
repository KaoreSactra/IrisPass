import { useEffect, useState } from 'react'
import { config, persist } from '../../src/main/store'
import { disconnect, syncNow, syncStatus } from '../../src/main/sync'
import { lock } from '../../src/main/vault'
import { isTheme, THEMES } from '../../src/shared/themes'
import { flush } from './shims/fs'
import { Secure } from './native'
import { findUpdate, install, VERSION } from './update'
import type { Notify, Page, Run } from './App'

export function Options({ run, go, busy, notify }: { run: Run; go: (page: Page) => void; busy: boolean; notify: Notify }) {
  const cfg = config()
  const [autofill, setAutofill] = useState(false)
  useEffect(() => {
    // Revê ao voltar da tela de configurações do Android.
    const check = (): void => void Secure.autofillStatus().then(({ enabled }) => setAutofill(enabled))
    check()
    document.addEventListener('visibilitychange', check)
    return () => document.removeEventListener('visibilitychange', check)
  }, [])
  const save = (change: Partial<typeof cfg>): void => void run(async () => {
    Object.assign(cfg, change)
    persist()
    await flush()
  })
  return (
    <div className="screen">
      <header className="m-bar"><button onClick={() => go({ name: 'list' })}>Voltar</button></header>
      <h2>Opções</h2>
      <label>Tema<select value={cfg.theme} onChange={(e) => { if (isTheme(e.target.value)) save({ theme: e.target.value }) }}>
        {Object.entries(THEMES).map(([id, theme]) => <option key={id} value={id}>{theme.name}</option>)}
      </select></label>
      <label>Bloquear após (minutos)<input type="number" min={1} max={240} value={cfg.idleMinutes} onChange={(e) => save({ idleMinutes: Math.max(1, Number(e.target.value)) })} /></label>
      <label>Limpar área de transferência após (segundos)<input type="number" min={5} max={600} value={cfg.clipboardSeconds} onChange={(e) => save({ clipboardSeconds: Math.max(5, Number(e.target.value)) })} /></label>
      <button onClick={() => void run(() => Secure.autofillSettings())}>{autofill ? 'Preenchimento automático ativado' : 'Ativar preenchimento automático'}</button>
      <p className="muted small">{cfg.repo} · {syncStatus().message}</p>
      <button disabled={busy} onClick={() => void run(syncNow)}>Sincronizar agora</button>
      <button disabled={busy} onClick={() => void run(async () => {
        const update = await findUpdate()
        if (update) await install(update)
        else notify(`Você já está na versão mais recente (${VERSION})`)
      })}>Procurar atualização · versão {VERSION}</button>
      <button className="danger" onClick={() => {
        if (!confirm('Desconectar apaga o token deste celular. As cópias dos cofres continuam no aparelho.')) return
        void run(async () => { lock(); disconnect(); await flush() })
      }}>Desconectar do GitHub</button>
    </div>
  )
}
