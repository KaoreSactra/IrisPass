import { useEffect, useRef, useState, type MouseEvent } from 'react'
import type { EntryAction, EntryData, SyncStatus, Tree, VaultInfo } from '../../shared/types'
import { EntryEditor } from './EntryEditor'
import { useAction } from './ui'
import { Report } from './Report'
import { QrCode } from './QrCode'
import { expiring, matches, SOON } from './search'
import { emojiFor } from '../../shared/icons'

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
  const [selected, setSelected] = useState<string[]>([])
  const [dismissed, setDismissed] = useState(false)
  const [note, setNote] = useState('')
  const search = useRef<HTMLInputElement>(null)

  useEffect(() => { void run(async () => setTree(await window.api.tree())) }, [version, run])

  const open = async (id: string) => {
    setTree(await window.api.tree())
    setDraft(await window.api.entry(id))
    setRevision((r) => r + 1)
  }
  const blank = (): EntryData => ({ id: null, groupId: newGroup(), title: '', username: tree?.defaultUser ?? '', password: '', url: '', notes: '', otp: '', attachments: [], tags: [], expires: null,
    urls: [], attributes: [], iconId: 0, color: '', sequence: '', autotype: true, windows: [] })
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
    else if (command === 'cleared') { setSelected([]); setDraft(null); setTree(await window.api.tree()) }
    else if (command === 'refresh' && draft?.id === value) await open(value)
  })))

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!tree) return
      const key = e.key.toLowerCase()
      if (e.ctrlKey && !e.shiftKey && key === 'n') { e.preventDefault(); setDraft(blank()); return }
      if (e.ctrlKey && key === 'f') { e.preventDefault(); search.current?.select(); return }
      if (document.querySelector('.overlay')) return
      const inSearch = e.target === search.current
      if (inSearch && e.key === 'Escape') { setQuery(''); return }
      const inList = e.target instanceof HTMLElement && !!e.target.closest('.list ul')
      if ((inSearch || inList) && (e.key === 'ArrowDown' || e.key === 'ArrowUp' || (inSearch && e.key === 'Enter'))) {
        e.preventDefault()
        const at = visible.findIndex((v) => v.id === draft?.id)
        const next = e.key === 'Enter' ? Math.max(at, 0) : Math.min(visible.length - 1, Math.max(0, at + (e.key === 'ArrowDown' ? 1 : -1)))
        const target = visible[next]
        if (target) { setSelected([]); select(target.id) }
        return
      }
      if (e.key === 'Delete' && selected.length > 1 && !(e.target instanceof HTMLInputElement) && !(e.target instanceof HTMLTextAreaElement)) {
        e.preventDefault()
        void run(() => window.api.selectionMenu(selected))
        return
      }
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

  const term = query.trim()
  const currentGroup = tree?.groups.find((g) => g.id === groupId) ?? tree?.groups[0]
  const visible = (tree?.entries ?? [])
    .filter((e) => (term ? !e.recycled && matches(e, term) : e.groupId === currentGroup?.id))
    .sort((a, b) => a.title.localeCompare(b.title, 'pt-BR'))

  if (!tree) return <p className="error">{error}</p>
  const root = tree.groups[0]!
  const group = currentGroup ?? root
  const soon = tree.entries.filter((e) => !e.recycled && expiring(e)).length

  const move = (ids: string[], target: string) => void run(async () => {
    await window.api.moveEntries(ids, target)
    setSelected([])
    setDraft(null)
    await reload()
  })

  /** Ctrl marca várias, Shift marca o intervalo. */
  const click = (event: MouseEvent, id: string) => {
    const base = selected.length ? selected : draft?.id ? [draft.id] : []
    if (event.ctrlKey) setSelected(base.includes(id) ? base.filter((x) => x !== id) : [...base, id])
    else if (event.shiftKey && base.length) {
      const a = visible.findIndex((v) => v.id === base[0])
      const b = visible.findIndex((v) => v.id === id)
      setSelected(visible.slice(Math.min(a, b), Math.max(a, b) + 1).map((v) => v.id))
    } else { setSelected([]); setNote(''); select(id) }
  }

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
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault()
                const data = event.dataTransfer.getData('application/x-irispass')
                if (data) move(JSON.parse(data) as string[], g.id)
              }}
              onClick={() => { setGroupId(g.id); setQuery(''); setSelected([]); setRemoving(false); setGroupName(null) }}>
              <span>{g.icon !== 48 && emojiFor(g.icon)} {g.depth === 0 ? 'Raiz' : g.name}</span>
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
          <input ref={search} type="search" placeholder="Buscar (Ctrl+F) · tag: url: user:" value={query} onChange={(e) => { setQuery(e.target.value); setSelected([]) }} />
          <button className="primary" onClick={create}>Nova</button>
        </header>
        {error && <p className="error" role="alert">{error}</p>}
        {soon > 0 && !dismissed && (
          <div className="warn">
            <button className="ghost" onClick={() => setQuery('is:vencendo')}>{soon} expirada(s) ou vencendo em {SOON / 86400000} dias</button>
            <button className="ghost" aria-label="Dispensar aviso" onClick={() => setDismissed(true)}>✕</button>
          </div>
        )}
        {selected.length > 1 && <p className="muted small note">{selected.length} selecionadas · botão direito ou arraste para um grupo</p>}
        {note && <p className="muted small note" role="status">{note}</p>}
        <ul>
          {visible.map((e) => (
            <li key={e.id}>
              <button draggable
                className={`item entry${draft?.id === e.id || selected.includes(e.id) ? ' active' : ''}${e.expired ? ' expired' : ''}`}
                style={e.color ? { boxShadow: `inset 3px 0 0 ${e.color}` } : undefined}
                onClick={(event) => click(event, e.id)}
                onDoubleClick={() => void run(async () => { await window.api.entryAction(e.id, 'copy:password'); setNote('Senha copiada') })}
                onDragStart={(event) => event.dataTransfer.setData('application/x-irispass', JSON.stringify(selected.includes(e.id) ? selected : [e.id]))}
                onContextMenu={(event) => {
                  event.preventDefault()
                  if (selected.length > 1 && selected.includes(e.id)) return void run(() => window.api.selectionMenu(selected))
                  setSelected([])
                  select(e.id)
                  void run(() => window.api.entryMenu(e.id))
                }}>
                {e.icon ? <img src={e.icon} alt="" />
                  : <b aria-hidden="true">{(e.iconId && emojiFor(e.iconId)) || (e.title || '?')[0]!.toUpperCase()}</b>}
                <span>{e.title || '(sem título)'}{e.expired && <em> · expirada</em>}</span>
                <small>{e.username || e.url}</small>
                {e.tags.length > 0 && <small className="tags">{e.tags.join(', ')}</small>}
              </button>
            </li>
          ))}
        </ul>
        {!visible.length && <p className="muted empty">{term ? 'Nada encontrado.' : 'Nenhuma entrada neste grupo.'}</p>}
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
