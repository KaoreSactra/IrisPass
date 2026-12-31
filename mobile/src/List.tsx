import { useState } from 'react'
import { Folder, KeyRound, Lock, Plus, RefreshCw, Search, Settings2, UserRound } from 'lucide-react'
import * as vault from '../../src/main/vault'
import { config } from '../../src/main/store'
import { syncNow, syncStatus } from '../../src/main/sync'
import { Avatar } from '../../src/renderer/src/Avatar'
import type { EntryData } from '../../src/shared/types'
import { copy } from './copy'
import type { Notify, Page, Run } from './App'

const fold = (text: string): string => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

const blank = (groupId: string, username: string): EntryData => ({ id: null, groupId, title: '', username, password: '', url: '', notes: '', otp: '', recovery: '', attachments: [], tags: [], expires: null, urls: [], attributes: [], iconId: null, color: '', sequence: '', autotype: true, windows: [] })

export function List({ run, go, notify }: { run: Run; go: (page: Page) => void; notify: Notify }) {
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState('')
  const tree = vault.tree()
  const hidden = new Set(tree.groups.filter((g) => g.recycle).map((g) => g.id))
  const words = fold(query).split(/\s+/).filter(Boolean)
  // Os grupos vêm em ordem de árvore: as subpastas são os seguintes com profundidade maior.
  const start = tree.groups.findIndex((g) => g.id === group)
  const inside = new Set<string>()
  for (let i = start; i >= 0 && i < tree.groups.length; i++) {
    if (i > start && tree.groups[i]!.depth <= tree.groups[start]!.depth) break
    // A lixeira só aparece quando ela mesma é escolhida.
    if (!hidden.has(tree.groups[i]!.id) || hidden.has(group)) inside.add(tree.groups[i]!.id)
  }
  const entries = tree.entries
    .filter((e) => (start >= 0 ? inside.has(e.groupId) : !hidden.has(e.groupId)))
    .filter((e) => { const all = fold(`${e.title} ${e.username} ${e.url} ${e.tags.join(' ')}`); return words.every((w) => all.includes(w)) })
    .sort((a, b) => a.title.localeCompare(b.title, 'pt-BR'))
  const names = vault.localVaults()
  const status = syncStatus()

  const quick = (id: string, field: 'username' | 'password'): void => void run(async () => {
    const value = vault.entryData(id)[field]
    if (value) await copy(field === 'password' ? 'Senha' : 'Usuário', value, notify)
    else notify('Campo vazio')
  })

  return (
    <div className="screen">
      <div className="m-bar">
        <header>
          <select aria-label="Cofre" value={tree.vault} onChange={(e) => void run(async () => {
            // Trocar para um cofre fechado leva à tela de senha.
            if (vault.dbOf(e.target.value)) await vault.select(e.target.value)
            else { vault.lock(); config().lastVault = e.target.value }
            setGroup('')
          })}>{names.map((n) => <option key={n}>{n}</option>)}</select>
          <button className="icon m-icon" aria-label="Sincronizar" onClick={() => void run(syncNow)}><RefreshCw className={status.state === 'syncing' ? 'spin' : ''} /></button>
          <button className="icon m-icon" aria-label="Opções" onClick={() => go({ name: 'options' })}><Settings2 /></button>
          <button className="icon m-icon" aria-label="Bloquear" onClick={() => void run(() => vault.lock())}><Lock /></button>
        </header>
        <div className="m-field"><Search aria-hidden="true" /><input type="search" aria-label="Buscar" placeholder="Buscar" value={query} onChange={(e) => setQuery(e.target.value)} /></div>
        <div className="m-field"><Folder aria-hidden="true" />
          <select aria-label="Pasta" value={group} onChange={(e) => setGroup(e.target.value)}>
            <option value="">Todas as pastas</option>
            {tree.groups.map((g) => <option key={g.id} value={g.id}>{'\u00a0\u00a0'.repeat(g.depth)}{g.name}</option>)}
          </select>
        </div>
      </div>
      <p className="muted small">{entries.length} {entries.length === 1 ? 'entrada' : 'entradas'} · {status.message}</p>
      {entries.length === 0 && <p className="muted m-empty">{query ? 'Nada encontrado.' : 'Esta pasta está vazia.'}</p>}
      <ul>
        {entries.map((e) => (
          <li key={e.id} className="m-card m-row">
            <button className="entry m-open" onClick={() => go({ name: 'detail', id: e.id })}>
              <Avatar title={e.title} image={e.icon} icon={e.iconId} />
              <span><strong>{e.title || '(sem título)'}</strong><small className="muted">{e.username}</small></span>
            </button>
            <button className="icon m-icon" aria-label={`Copiar usuário de ${e.title}`} onClick={() => quick(e.id, 'username')}><UserRound /></button>
            <button className="icon m-icon" aria-label={`Copiar senha de ${e.title}`} onClick={() => quick(e.id, 'password')}><KeyRound /></button>
          </li>
        ))}
      </ul>
      <button className="primary m-fab" aria-label="Nova entrada" onClick={() => go({ name: 'edit', data: blank(group && !hidden.has(group) ? group : tree.groups[0]!.id, tree.defaultUser) })}><Plus /></button>
    </div>
  )
}
