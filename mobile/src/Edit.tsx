import { useState } from 'react'
import * as vault from '../../src/main/vault'
import { syncNow } from '../../src/main/sync'
import { config } from '../../src/main/store'
import { generate } from '../../src/main/generator'
import type { EntryData } from '../../src/shared/types'
import { Strength } from '../../src/renderer/src/Strength'
import { flush } from './shims/fs'
import type { Run } from './App'

export function Edit({ initial, run, busy }: { initial: EntryData; run: Run; busy: boolean }) {
  const [data, setData] = useState(initial)
  const [show, setShow] = useState(false)
  const set = (change: Partial<EntryData>): void => setData({ ...data, ...change })
  const groups = vault.tree().groups.filter((g) => !g.recycle || g.id === initial.groupId)

  return (
    <form className="screen" onSubmit={(e) => {
      e.preventDefault()
      void run(async () => {
        await vault.saveEntry(data)
        await flush()
        history.back()
        void syncNow()
      })
    }}>
      <header className="m-bar">
        <button type="button" onClick={() => history.back()}>Cancelar</button>
        <button className="primary" disabled={busy}>Salvar</button>
      </header>
      <label>Título<input value={data.title} onChange={(e) => set({ title: e.target.value })} /></label>
      <label>Usuário<input autoCapitalize="none" autoComplete="off" value={data.username} onChange={(e) => set({ username: e.target.value })} /></label>
      <label>Senha<input type={show ? 'text' : 'password'} autoCapitalize="none" autoComplete="off" value={data.password} onChange={(e) => set({ password: e.target.value })} /></label>
      <Strength password={data.password} />
      <div className="row">
        <button type="button" onClick={() => setShow(!show)}>{show ? 'Ocultar' : 'Mostrar'}</button>
        <button type="button" onClick={() => void run(() => { set({ password: generate(config().generator) }); setShow(true) })}>Gerar</button>
      </div>
      <label>Site<input type="url" inputMode="url" autoCapitalize="none" value={data.url} onChange={(e) => set({ url: e.target.value })} /></label>
      <label>TOTP (chave ou otpauth://)<input autoCapitalize="none" autoComplete="off" value={data.otp} onChange={(e) => set({ otp: e.target.value })} /></label>
      <label>Códigos de recuperação<textarea rows={4} autoCapitalize="none" autoComplete="off" spellCheck={false} placeholder="Um código por linha" value={data.recovery} onChange={(e) => set({ recovery: e.target.value })} /></label>
      <label>Grupo<select value={data.groupId} onChange={(e) => set({ groupId: e.target.value })}>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
      <label>Notas<textarea rows={4} value={data.notes} onChange={(e) => set({ notes: e.target.value })} /></label>
    </form>
  )
}
