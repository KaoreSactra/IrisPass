import { useState } from 'react'
import type { PickerItem } from '../../shared/types'
import { Modal } from './ui'

export interface PickerData { title: string; items: PickerItem[] }

/** Escolha da conta depois do atalho global. Enter digita a marcada. */
export function Picker({ data, onDone }: { data: PickerData; onDone: (id: string | null) => void }) {
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const term = query.trim().toLowerCase()
  const matched = data.items.filter((i) => i.matched)
  const items = (term
    ? data.items.filter((i) => `${i.title} ${i.username} ${i.vault}`.toLowerCase().includes(term))
    : matched.length ? matched : data.items).slice(0, 50)

  return (
    <Modal title="Digitar em qual janela e conta?" onClose={() => onDone(null)}>
      <p className="muted small">Janela: {data.title || '(sem título)'}{!matched.length && ' · nenhuma entrada combina'}</p>
      <input autoFocus placeholder="Filtrar" value={query} onChange={(e) => { setQuery(e.target.value); setIndex(0) }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setIndex(Math.min(index + 1, items.length - 1)) }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setIndex(Math.max(index - 1, 0)) }
          else if (e.key === 'Enter' && items[index]) onDone(items[index].id)
          else if (e.key === 'Escape') onDone(null)
        }} />
      {items.map((item, i) => (
        <button key={item.id} className={i === index ? 'item active' : 'item'} onClick={() => onDone(item.id)}>
          <span>{item.title || '(sem título)'}</span>
          <small>{item.username} · {item.vault}</small>
        </button>
      ))}
    </Modal>
  )
}
