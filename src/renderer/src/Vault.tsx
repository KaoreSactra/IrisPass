import { useEffect, useRef, useState, type MouseEvent } from 'react'
import type { EntryAction, EntryData, SyncStatus, Tree, VaultInfo } from '../../shared/types'
import { EntryEditor } from './EntryEditor'
import { useAction } from './ui'
import { Report } from './Report'
import { QrCode } from './QrCode'
import { Avatar } from './Avatar'
import { ChevronDown, ChevronRight, Cloud, Folder, FolderPlus, HardDrive, KeyRound, Lock, LockOpen, MoreHorizontal, Pencil, Plus, RefreshCw, Search, Settings as SettingsIcon, ShieldCheck, ShieldOff, Trash2, X } from 'lucide-react'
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
  const [collapsed, setCollapsed] = useState<string[]>(() => JSON.parse(localStorage.getItem('collapsed') ?? '[]') as string[])
  const search = useRef<HTMLInputElement>(null)

  useEffect(() => { void run(async () => setTree(await window.api.tree())) }, [version, run])

  const open = async (id: string) => {
    setTree(await window.api.tree())
    setDraft(await window.api.entry(id))
    setRevision((r) => r + 1)
  }
  const blank = (): EntryData => ({ id: null, groupId: newGroup(), title: '', username: tree?.defaultUser ?? '', password: '', url: '', notes: '', otp: '', attachments: [], tags: [], expires: null,
    recovery: '', urls: [], attributes: [], iconId: 0, color: '', sequence: '', autotype: true, windows: [] })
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

  // Os grupos vêm em ordem de árvore: os descendentes são os seguintes com profundidade maior.
  const branch = (at: number) => {
    let end = at + 1
    while (end < tree.groups.length && tree.groups[end]!.depth > tree.groups[at]!.depth) end++
    return tree.groups.slice(at, end)
  }
  let closedDepth = Infinity
  const shownGroups = tree.groups.map((g, at) => ({ g, inside: branch(at) })).filter(({ g }) => {
    if (g.depth > closedDepth) return false
    closedDepth = collapsed.includes(g.id) ? g.depth : Infinity
    return true
  })
  const setFolded = (next: string[]) => {
    setCollapsed(next)
    localStorage.setItem('collapsed', JSON.stringify(next))
  }
  const toggle = (id: string) => {
    if (collapsed.includes(id)) return setFolded(collapsed.filter((x) => x !== id))
    setFolded([...collapsed, id])
    // A pasta aberta não pode ficar escondida dentro da que foi fechada.
    if (branch(tree.groups.findIndex((g) => g.id === id)).some((g) => g.id === group.id)) setGroupId(id)
  }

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
    if (groupName!.mode === 'add') {
      await window.api.addGroup(group.id, groupName!.value)
      setFolded(collapsed.filter((x) => x !== group.id))
    }
    else await window.api.renameGroup(group.id, groupName!.value)
    setGroupName(null)
    await reload()
  })

  const locked = vaults.filter((x) => x.open).length
  return (
    <div className="shell">
      <aside>
        <div className="section">
          <span>Cofres</span>
          <button className="icon" title="Novo ou importar" onClick={onAdd}><Plus size={15} /></button>
        </div>
        <div className="vaults">
          {vaults.map((v, i) => (
            <div key={v.name} className={v.name === tree.vault ? 'nav active' : 'nav'} onContextMenu={(event) => { event.preventDefault(); void run(() => window.api.vaultMenu(v.name)) }}>
              <button className="nav-main" onClick={() => onOpen(v.name)} title={`${v.open ? 'Aberto' : 'Bloqueado'} · Ctrl+${i + 1}`}>
                {v.open ? <LockOpen size={15} className="ok" /> : <Lock size={15} />}
                <span>{v.name}</span>
                {v.cloud ? <Cloud size={13} className={v.pending ? 'pending' : 'faint'} /> : <HardDrive size={13} className="faint" />}
              </button>
              <button className="icon more" title="Opções do cofre" onClick={() => void run(() => window.api.vaultMenu(v.name))}><MoreHorizontal size={15} /></button>
            </div>
          ))}
        </div>

        <div className="section">
          <span>Grupos</span>
          <button className="icon" title="Novo grupo" onClick={() => setGroupName({ mode: 'add', value: '' })}><FolderPlus size={15} /></button>
          {group.depth > 0 && <button className="icon" title="Renomear grupo" onClick={() => setGroupName({ mode: 'rename', value: group.name })}><Pencil size={14} /></button>}
          {group.depth > 0 && (
            <button className={removing ? 'icon danger confirm' : 'icon'} title="Excluir grupo" onClick={() => {
              if (!removing) return setRemoving(true)
              void run(async () => { await window.api.deleteGroup(group.id); setRemoving(false); await reload() })
            }}>{removing ? 'Excluir?' : <Trash2 size={14} />}</button>
          )}
        </div>
        {groupName && (
          <form className="group-form" onSubmit={(e) => { e.preventDefault(); submitGroup() }}
            onKeyDown={(e) => { if (e.key === 'Escape') setGroupName(null) }}>
            <input value={groupName.value} onChange={(e) => setGroupName({ ...groupName, value: e.target.value })} placeholder="Nome do grupo" autoFocus required />
            <button className="primary">OK</button>
          </form>
        )}
        <nav>
          {shownGroups.map(({ g, inside }) => (
            <div key={g.id} className={g.id === group.id && !term ? 'nav active' : 'nav'}>
              {g.depth > 0 && inside.length > 1
                ? (
                  <button className="fold" style={{ marginLeft: (g.depth - 1) * 14 }} aria-expanded={!collapsed.includes(g.id)}
                    aria-label={`${collapsed.includes(g.id) ? 'Expandir' : 'Recolher'} ${g.name}`} onClick={() => toggle(g.id)}>
                    {collapsed.includes(g.id) ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                  </button>
                )
                : g.depth > 0 && <span className="fold" style={{ marginLeft: (g.depth - 1) * 14 }} />}
              <button className="nav-main"
                onContextMenu={(event) => { event.preventDefault(); setGroupId(g.id); void run(() => window.api.groupMenu(g.id)) }}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault()
                  const data = event.dataTransfer.getData('application/x-irispass')
                  if (data) move(JSON.parse(data) as string[], g.id)
                }}
                onClick={() => { setGroupId(g.id); setQuery(''); setSelected([]); setRemoving(false); setGroupName(null) }}>
                {g.depth === 0 ? <KeyRound size={15} /> : g.recycle ? <Trash2 size={15} />
                  : g.icon !== 48 && emojiFor(g.icon) ? <i className="emoji">{emojiFor(g.icon)}</i> : <Folder size={15} />}
                <span>{g.depth === 0 ? 'Raiz' : g.name}</span>
                <small>{tree.entries.filter((e) => (collapsed.includes(g.id) ? inside.some((x) => x.id === e.groupId) : e.groupId === g.id)).length || ''}</small>
              </button>
            </div>
          ))}
        </nav>

        <footer>
          <button className={`sync sync-${sync.state}`} title="Sincronizar agora" onClick={() => void run(() => window.api.syncNow())}>
            <RefreshCw size={13} className={sync.state === 'syncing' ? 'spin' : ''} /><span>{sync.message}</span>
          </button>
          <div className="toolbar">
            <button className="icon" title="Relatório de senhas" onClick={() => setReport(true)}><ShieldCheck size={17} /></button>
            <button className="icon" title="Configurações" onClick={onSettings}><SettingsIcon size={17} /></button>
            <span className="grow" />
            {locked > 1 && <button className="icon" title="Bloquear todos (Ctrl+Shift+L)" onClick={() => void run(() => window.api.lock(null))}><ShieldOff size={17} /></button>}
            <button className="icon" title="Bloquear (Ctrl+L)" onClick={() => void run(() => window.api.lock(tree.vault))}><Lock size={17} /></button>
          </div>
        </footer>
      </aside>

      <section className="list">
        <header>
          <div className="search">
            <Search size={15} />
            <input ref={search} type="search" placeholder="Buscar (Ctrl+F)" title="Filtros: tag: url: user: titulo: is:expirada is:vencendo"
              value={query} onChange={(e) => { setQuery(e.target.value); setSelected([]) }} />
          </div>
          <button className="primary square" title="Nova entrada (Ctrl+N)" onClick={create}><Plus size={17} /></button>
        </header>
        <div className="list-title">
          <strong>{term ? 'Resultados' : group.depth === 0 ? 'Raiz' : group.name}</strong>
          <span>{selected.length > 1 ? `${selected.length} selecionadas` : visible.length}</span>
        </div>
        {error && <p className="error note" role="alert">{error}</p>}
        {soon > 0 && !dismissed && (
          <div className="warn">
            <button onClick={() => setQuery('is:vencendo')}>{soon} expirada(s) ou vencendo em {SOON / 86400000} dias</button>
            <button className="icon" aria-label="Dispensar aviso" onClick={() => setDismissed(true)}><X size={14} /></button>
          </div>
        )}
        {note && <p className="muted small note" role="status">{note}</p>}
        <ul>
          {visible.map((e) => (
            <li key={e.id}>
              <button draggable
                className={`entry${draft?.id === e.id || selected.includes(e.id) ? ' active' : ''}${e.expired ? ' expired' : ''}`}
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
                <Avatar title={e.title} image={e.icon} icon={e.iconId} />
                <span>{e.title || '(sem título)'}{e.expired && <em>expirada</em>}</span>
                <small>{e.username || e.url || '—'}</small>
                {e.tags.length > 0 && <div className="tags">{e.tags.map((t) => <i key={t}>{t}</i>)}</div>}
              </button>
            </li>
          ))}
        </ul>
        {!visible.length && <p className="muted empty">{term ? 'Nada encontrado.' : 'Nenhuma entrada neste grupo.'}</p>}
      </section>

      <section className="detail">
        {draft
          ? <EntryEditor key={`${draft.id ?? 'new'}-${revision}`} initial={draft} groups={tree.groups}
              image={tree.entries.find((e) => e.id === draft.id)?.icon ?? null}
              onQr={() => setQr(draft.id!)}
              onRestored={() => open(draft.id!)}
              onSaved={async (id) => { await reload(); setDraft(await window.api.entry(id)) }}
              onDeleted={async () => { setDraft(null); await reload() }} />
          : (
            <div className="blank">
              <KeyRound size={42} strokeWidth={1.3} />
              <p>Selecione uma entrada ou crie uma nova.</p>
              <button className="primary" onClick={create}><Plus size={16} /> Nova entrada</button>
            </div>
          )}
      </section>
      {qr && <QrCode id={qr} onClose={() => setQr(null)} />}
      {report && <Report onClose={() => setReport(false)} onOpen={(id) => { setReport(false); void run(() => open(id)) }} />}
    </div>
  )
}
