import { useEffect, useState } from 'react'
import { ArrowLeft, Copy, ExternalLink, Eye, EyeOff, Pencil, Trash2 } from 'lucide-react'
import * as vault from '../../src/main/vault'
import { syncNow } from '../../src/main/sync'
import { totp } from '../../src/main/totp'
import { Avatar } from '../../src/renderer/src/Avatar'
import { copy } from './copy'
import { flush } from './shims/fs'
import type { Notify, Page, Run } from './App'

export function Detail({ id, run, go, notify }: { id: string; run: Run; go: (page: Page) => void; notify: Notify }) {
  const [shown, setShown] = useState<Set<string>>(new Set())
  const [, tick] = useState(0)
  useEffect(() => { const timer = setInterval(() => tick((t) => t + 1), 1000); return () => clearInterval(timer) }, [])

  let data
  try {
    data = vault.entryData(id)
  } catch {
    return <div className="screen"><p className="muted">Entrada removida.</p><button onClick={() => go({ name: 'list' })}>Voltar</button></div>
  }
  const code = totp(data.otp)
  const info = vault.tree().entries.find((e) => e.id === id)

  const field = (label: string, value: string, secret = false, link = false) => {
    if (!value) return null
    const visible = !secret || shown.has(label)
    return (
      <section className="m-card m-value" key={label}>
        <div>
          <small className="muted">{label}</small>
          <p>{visible ? value : '••••••••••'}</p>
        </div>
        {secret && (
          <button className="icon m-icon" aria-label={visible ? `Ocultar ${label}` : `Mostrar ${label}`}
            onClick={() => { const next = new Set(shown); if (!next.delete(label)) next.add(label); setShown(next) }}>
            {visible ? <EyeOff /> : <Eye />}
          </button>
        )}
        {link && /^https?:\/\//i.test(value) && <button className="icon m-icon" aria-label="Abrir site" onClick={() => window.open(value, '_blank', 'noopener')}><ExternalLink /></button>}
        <button className="icon m-icon" aria-label={`Copiar ${label}`} onClick={() => void run(() => copy(label, value, notify))}><Copy /></button>
      </section>
    )
  }

  return (
    <div className="screen">
      <header className="m-bar">
        <button className="icon m-icon" aria-label="Voltar" onClick={() => go({ name: 'list' })}><ArrowLeft /></button>
        <button className="icon m-icon" aria-label="Editar" onClick={() => go({ name: 'edit', data })}><Pencil /></button>
      </header>
      <div className="m-hero">
        <Avatar title={data.title} image={info?.icon ?? null} icon={info?.iconId ?? 0} large />
        <h2>{data.title || '(sem título)'}</h2>
      </div>
      {field('Usuário', data.username)}
      {field('Senha', data.password, true)}
      {code && (
        <section className="m-card m-value">
          <div>
            <small className="muted">Código TOTP · {code.remaining}s</small>
            <p className="m-code">{code.code}</p>
            <progress max={30} value={Math.min(30, code.remaining)} />
          </div>
          <button className="icon m-icon" aria-label="Copiar código" onClick={() => void run(() => copy('Código', code.code, notify))}><Copy /></button>
        </section>
      )}
      {field('Site', data.url, false, true)}
      {data.urls.map((url, i) => field(`Site ${i + 2}`, url, false, true))}
      {data.attributes.map((a) => field(a.name, a.value, a.protected))}
      {field('Códigos de recuperação', data.recovery, true)}
      {field('Notas', data.notes)}
      <button className="danger" onClick={() => {
        if (!confirm('Excluir esta entrada? Fora da lixeira ela vai para a lixeira; dentro, é apagada de vez.')) return
        void run(async () => {
          await vault.deleteEntry(id)
          await flush()
          go({ name: 'list' })
          void syncNow()
        })
      }}><Trash2 aria-hidden="true" /> Excluir</button>
    </div>
  )
}
