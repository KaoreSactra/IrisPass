import { useEffect, useState } from 'react'
import type { KeyFileAction, VaultSettings } from '../../shared/types'
import { useAction } from './ui'

export function VaultOptions({ refresh }: { refresh: () => Promise<void> }) {
  const [data, setData] = useState<VaultSettings | null>(null)
  const [password, setPassword] = useState('')
  const [note, setNote] = useState('')
  const { busy, error, run } = useAction()
  useEffect(() => { void run(async () => setData(await window.api.vaultSettings())) }, [run])

  const keyFile = (action: KeyFileAction) => void run(async () => {
    setNote('')
    const message = await window.api.changeKeyFile(password, action)
    if (message) { setPassword(''); setNote(message); await refresh() }
  })

  if (!data) return error ? <p className="error">{error}</p> : null
  return (
    <>
      <h3>Este cofre</h3>
      <label>Nome<input value={data.name} onChange={(e) => setData({ ...data, name: e.target.value })} /></label>
      <label>Usuário padrão das entradas novas<input value={data.defaultUser} onChange={(e) => setData({ ...data, defaultUser: e.target.value })} /></label>
      <label>Versões guardadas no histórico<input type="number" min={0} max={100} value={data.historyMax} onChange={(e) => setData({ ...data, historyMax: Number(e.target.value) })} /></label>
      <label className="check"><input type="checkbox" checked={data.recycleBin} onChange={(e) => setData({ ...data, recycleBin: e.target.checked })} />Usar lixeira</label>
      <label>Segundo destino no GitHub (opcional)<input placeholder="dono/repositório" value={data.mirror} onChange={(e) => setData({ ...data, mirror: e.target.value })} /></label>
      <p className="muted small">O app junta as alterações dos dois repositórios. A senha mestra precisa ser a mesma e o cofre precisa estar desbloqueado.</p>
      <button disabled={busy} onClick={() => void run(async () => { await window.api.saveVaultSettings(data); await refresh(); setNote('Salvo') })}>Salvar cofre</button>

      <h3>Arquivo-chave</h3>
      <label>Senha mestra atual<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
      <div className="row">
        <button disabled={busy || !password} onClick={() => keyFile('new')}>Gerar novo</button>
        <button disabled={busy || !password} onClick={() => keyFile('existing')}>Usar um existente</button>
        <button disabled={busy || !password} className="ghost danger" onClick={() => keyFile('remove')}>Remover</button>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {note && <p className="muted small" role="status">{note}</p>}
    </>
  )
}
