import { useState } from 'react'
import { useAction } from './ui'

export function MergeFile({ refresh }: { refresh: () => Promise<void> }) {
  const [path, setPath] = useState<string | null>(null)
  const [password, setPassword] = useState('')
  const [keyFile, setKeyFile] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const { busy, error, run } = useAction()
  const file = (full: string): string => full.split('\\').pop()!

  return (
    <>
      <h3>Mesclar com outro arquivo</h3>
      <p className="muted small">Uma cópia deste cofre é juntada pelo histórico, inclusive as exclusões. De um banco diferente entram só as entradas que faltam.</p>
      <button onClick={() => void run(async () => { setNote(''); setPath(await window.api.pickDatabase()) })}>
        {path ? file(path) : 'Escolher .kdbx…'}
      </button>
      {path && (
        <>
          <label>Senha do outro arquivo<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
          <button className="ghost" onClick={() => void run(async () => setKeyFile(await window.api.pickKeyFile()))}>
            {keyFile ? `Arquivo-chave: ${file(keyFile)}` : 'Usar arquivo-chave…'}
          </button>
          <button className="primary" disabled={busy} onClick={() => void run(async () => {
            setNote(await window.api.mergeFile(path, password, keyFile))
            setPath(null); setPassword(''); setKeyFile(null)
            await refresh()
          })}>{busy ? 'Mesclando…' : 'Mesclar'}</button>
        </>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      {note && <p className="muted small" role="status">{note}</p>}
    </>
  )
}
