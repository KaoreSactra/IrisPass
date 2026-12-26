import { useEffect, useState } from 'react'
import type { EntryAction, EntryData, SyncStatus, Tree, VaultInfo } from '../../shared/types'
import { EntryEditor } from './EntryEditor'
import { useAction } from './ui'
import { Report } from './Report'
import { QrCode } from './QrCode'

interface Props {
  version: number; sync: SyncStatus; vaults: VaultInfo[]
  onOpen: (name: string) => void; onAdd: () => void; onSettings: () => void
}

export function Vault({ version, sync, vaults, onOpen, onAdd, onSettings }: Props) {
  const [tree, setTree] = useState<Tree | null>(null)
  const [groupId, setGroupId] = useState('')
  const [query, setQuery] = useState('')
  const [draft, setDraft] = useState<EntryData | null>(null)
  const [groupName, setGroupName] = useState<{ mode: 'add' | 'rename'; value: string } | null>(null)
  const [removing, setRemoving] = useState(false)
  const { error, run } = useAction()
  const [revision, setRevision] = useState(0)
  const [report, setReport] = useState(false)
  const [qr, setQr] = useState<string | null>(null)

  useEffect(() => { void run(async () => setTree(await window.api.tree())) }, [version, run])

  const open = async (id: string) => {
    setTree(await window.api.tree())
    setDraft(await window.api.entry(id))
    setRevision((r) => r + 1)
  }
  const blank = (): EntryData => ({ id: null, groupId: newGroup(), title: '', username: '', password: '', url: '', notes: '', otp: '', attachments: [], tags: [], expires: null, urls: [], attributes: [] })
  const newGroup = (): string => {
    const current = tree?.groups.find((g) => g.id === groupId)
    return current && !current.recycle ? current.id : tree?.groups[0]?.id ?? ''
  }

  useEffect(() => window.onMenu((command, value) => void run(async () => {
    if (command === 'error') throw new Error(value)
    if (command === 'qr') setQr(value)
    else if (command === 'new') setDraft(blank())
    else if (command === 'edit') await open(value)
    else if (command === 'removed') { setDraft((d) => (d?.id === value ? null : d)); setTree(await window.api.tree()) }
    else if (draft?.id === value) await open(value)
  })))

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!tree) return
      const key = e.key.toLowerCase()
      if (e.ctrlKey && !e.shiftKey && key === 'n') { e.preventDefault(); setDraft(blank()); return }
      const id = draft?.id
      // Dentro de um campo, Ctrl+C e Delete continuam editando texto.
      if (!id || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (e.ctrlKey && key === 'c' && window.getSelection()?.toString()) return
      const plain: Record<string, EntryAction | 'edit'> = { b: 'copy:username', c: 'copy:password', u: 'copy:url', t: 'copy:totp', k: 'clone', e: 'edit' }
      const shifted: Record<string, EntryAction> = { u: 'openUrl', d: 'favicon', v: 'autotype' }
      const action: EntryAction | 'edit' | undefined = e.ctrlKey
        ? (e.shiftKey ? shifted[key] : plain[key])
        : e.key === 'Delete' ? 'delete' : undefined
      if (!action) return
      e.preventDefault()
      if (action === 'edit') { document.querySelector<HTMLInputElement>('.editor input')?.focus(); return }
      void run(async () => {
        const result = await window.api.entryAction(id, action)
        if (result === 'removed') { setDraft(null); setTree(await window.api.tree()) }
        else if (action === 'clone' && result) await open(result)
        else if (action === 'favicon') await open(id)
      })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (!tree) return <p className="error">{error}</p>
  const root = tree.groups[0]!
  const group = tree.groups.find((g) => g.id === groupId) ?? root
  const term = query.trim().toLowerCase()
  const entries = tree.entries
    .filter((e) => term
      ? !e.recycled && `${e.title} ${e.username} ${e.url} ${e.urls.join(' ')} ${e.tags.join(' ')}`.toLowerCase().includes(term)
      : e.groupId === group.id)
    .sort((a, b) => a.title.localeCompare(b.title, 'pt-BR'))

  const reload = async () => setTree(await window.api.tree())
  const select = (id: string) => void run(async () => setDraft(await window.api.entry(id)))
  const create = () => setDraft(blank())

  const submitGroup = () => void run(async () => {
    if (groupName!.mode === 'add') await window.api.addGroup(group.id, groupName!.value)
    else await window.api.renameGroup(group.id, groupName!.value)
    setGroupName(null)
    await reload()
  })

  return (
    <div className="shell">
      <aside>
        <div className="vaults">
          {vaults.map((v, i) => (
            <button key={v.name} className={v.name === tree.vault ? 'item vault active' : 'item vault'} onClick={() => onOpen(v.name)}
              title={`${v.open ? 'Aberto' : 'Bloqueado'} · Ctrl+${i + 1}`}>
              <span><i className={v.open ? 'dot open' : 'dot'} />{v.name}</span>
              <small>{v.cloud ? (v.pending ? 'pendente' : 'GitHub') : 'só neste PC'}</small>
            </button>
          ))}
          <button className="ghost small" onClick={onAdd}>+ Novo ou importar</button>
        </div>
        <nav>
          {tree.groups.map((g) => (
            <button key={g.id} className={g.id === group.id && !term ? 'item active' : 'item'} style={{ paddingLeft: 12 + g.depth * 14 }}
              onContextMenu={(event) => { event.preventDefault(); setGroupId(g.id); void run(() => window.api.groupMenu(g.id)) }}
              onClick={() => { setGroupId(g.id); setQuery(''); setRemoving(false); setGroupName(null) }}>
              {g.depth === 0 ? 'Raiz' : g.name}
            </button>
          ))}
        </nav>
        {groupName ? (
          <form className="group-form" onSubmit={(e) => { e.preventDefault(); submitGroup() }}>
            <input value={groupName.value} onChange={(e) => setGroupName({ ...groupName, value: e.target.value })} placeholder="Nome do grupo" autoFocus required />
            <button className="primary">OK</button>
            <button type="button" className="ghost" onClick={() => setGroupName(null)}>Cancelar</button>
          </form>
        ) : (
          <div className="row">
            <button className="ghost" onClick={() => setGroupName({ mode: 'add', value: '' })}>Novo grupo</button>
            {group.depth > 0 && <button className="ghost" onClick={() => setGroupName({ mode: 'rename', value: group.name })}>Renomear</button>}
            {group.depth > 0 && (
              <button className="ghost danger" onClick={() => {
                if (!removing) return setRemoving(true)
                void run(async () => { await window.api.deleteGroup(group.id); setRemoving(false); await reload() })
              }}>{removing ? 'Confirmar exclusão' : 'Excluir'}</button>
            )}
          </div>
        )}
        <footer>
          <button className={`ghost small sync-${sync.state}`} title="Sincronizar agora" onClick={() => void run(() => window.api.syncNow())}>{sync.message}</button>
          <div className="row">
            <button className="ghost" onClick={() => setReport(true)}>Relatório</button>
            <button className="ghost" onClick={onSettings}>Configurações</button>
            <button className="ghost" onClick={() => void run(() => window.api.lock(tree.vault))} title="Ctrl+L">Bloquear</button>
            {vaults.filter((v) => v.open).length > 1 && <button className="ghost" onClick={() => void run(() => window.api.lock(null))} title="Ctrl+Shift+L">Bloquear todos</button>}
          </div>
        </footer>
      </aside>

      <section className="list">
        <header>
          <input type="search" placeholder="Buscar em todo o cofre" value={query} onChange={(e) => setQuery(e.target.value)} />
          <button className="primary" onClick={create}>Nova</button>
        </header>
        {error && <p className="error" role="alert">{error}</p>}
        <ul>
          {entries.map((e) => (
            <li key={e.id}>
              <button className={`item entry${draft?.id === e.id ? ' active' : ''}${e.expired ? ' expired' : ''}`} onClick={() => select(e.id)}
                onContextMenu={(event) => { event.preventDefault(); select(e.id); void run(() => window.api.entryMenu(e.id)) }}>
                {e.icon ? <img src={e.icon} alt="" /> : <b aria-hidden="true">{(e.title || '?')[0]!.toUpperCase()}</b>}
                <span>{e.title || '(sem título)'}{e.expired && <em> · expirada</em>}</span>
                <small>{e.username || e.url}</small>
                {e.tags.length > 0 && <small className="tags">{e.tags.join(', ')}</small>}
              </button>
            </li>
          ))}
        </ul>
        {!entries.length && <p className="muted empty">{term ? 'Nada encontrado.' : 'Nenhuma entrada neste grupo.'}</p>}
      </section>

      <section className="detail">
        {draft
          ? <EntryEditor key={`${draft.id ?? 'new'}-${revision}`} initial={draft} groups={tree.groups}
              onQr={() => setQr(draft.id!)}
              onRestored={() => open(draft.id!)}
              onSaved={async (id) => { await reload(); setDraft(await window.api.entry(id)) }}
              onDeleted={async () => { setDraft(null); await reload() }} />
          : <p className="muted empty">Selecione uma entrada ou crie uma nova.</p>}
      </section>
      {qr && <QrCode id={qr} onClose={() => setQr(null)} />}
      {report && <Report onClose={() => setReport(false)} onOpen={(id) => { setReport(false); void run(() => open(id)) }} />}
    </div>
  )
}
