import { useState, type FormEvent } from 'react'
import type { AppState } from '../../shared/types'
import { useAction } from './ui'
import { Strength } from './Strength'

interface Props { state: AppState; refresh: () => Promise<void>; onSettings: () => void; preferred: string | null; onCancel?: () => void }

export function LockScreen({ state, refresh, onSettings, preferred, onCancel }: Props) {
  const [creating, setCreating] = useState(false)
  const [selected, setSelected] = useState(preferred ?? '')
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [picked, setPicked] = useState<string | null>(null)
  const [cloud, setCloud] = useState(true)
  const [withKey, setWithKey] = useState(false)
  const { busy, error, run } = useAction()
  const vault = state.vaults.some((v) => v.name === selected) ? selected : state.vaults[0]?.name ?? ''
  const isNew = creating || state.vaults.length === 0
  // O caminho do arquivo-chave usado da última vez já vem preenchido.
  const keyFile = picked ?? state.vaults.find((v) => v.name === vault)?.keyFile ?? null

  const submit = (event: FormEvent) => {
    event.preventDefault()
    void run(async () => {
      if (isNew) {
        if (password !== confirm) throw new Error('As senhas não conferem')
        await window.api.create(name, password, withKey, cloud)
      } else await window.api.unlock(vault, password, keyFile)
      await refresh()
    })
  }

  return (
    <main className="lock">
      <form className="card" onSubmit={submit}>
        <h1>IrisPass</h1>
        <p className="muted">{isNew ? 'Criar um cofre novo' : 'Desbloquear cofre'}</p>
        {isNew ? (
          <label>Nome do cofre<input value={name} onChange={(e) => setName(e.target.value)} required autoFocus /></label>
        ) : (
          <label>Cofre
            <select value={vault} onChange={(e) => { setSelected(e.target.value); setPicked(null) }}>
              {state.vaults.map((v) => <option key={v.name} value={v.name}>{v.name}{v.cloud ? '' : ' (só neste PC)'}{v.pending ? ' (envio pendente)' : ''}</option>)}
            </select>
          </label>
        )}
        <label>Senha mestra<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required={isNew} autoFocus={!isNew} /></label>
        {isNew ? (
          <>
            <Strength password={password} />
            <label>Repita a senha<input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required /></label>
            <label className="check"><input type="checkbox" checked={withKey} onChange={(e) => setWithKey(e.target.checked)} />Gerar também um arquivo-chave</label>
            <label className="check"><input type="checkbox" checked={cloud} onChange={(e) => setCloud(e.target.checked)} />Sincronizar com o GitHub</label>
            <p className="muted small">Não existe recuperação: sem a senha (e o arquivo-chave), o cofre não abre.</p>
          </>
        ) : (
          <button type="button" className="ghost" onClick={() => void run(async () => setPicked(await window.api.pickKeyFile()))}>
            {keyFile ? `Arquivo-chave: ${keyFile.split('\\').pop()}` : 'Usar arquivo-chave…'}
          </button>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" disabled={busy}>{busy ? 'Aguarde…' : isNew ? 'Criar cofre' : 'Desbloquear'}</button>
        <div className="row">
          {onCancel && <button type="button" className="ghost" onClick={onCancel}>Cancelar</button>}
          {state.vaults.length > 0 && <button type="button" className="ghost" onClick={() => setCreating(!creating)}>{creating ? 'Voltar' : 'Novo cofre'}</button>}
          <button type="button" className="ghost" onClick={() => void run(async () => { await window.api.importVault(); await refresh() })}>Importar .kdbx</button>
          <button type="button" className="ghost" onClick={onSettings}>Configurações</button>
        </div>
        <p className={`muted small sync-${state.sync.state}`}>{state.sync.message}</p>
      </form>
    </main>
  )
}
