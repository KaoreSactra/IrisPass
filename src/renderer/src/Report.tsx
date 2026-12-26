import { useEffect, useState } from 'react'
import type { HealthItem } from '../../shared/types'
import { Modal, useAction } from './ui'

export function Report({ onClose, onOpen }: { onClose: () => void; onOpen: (id: string) => void }) {
  const [items, setItems] = useState<HealthItem[] | null>(null)
  const { error, run } = useAction()
  useEffect(() => { void run(async () => setItems(await window.api.health())) }, [run])
  return (
    <Modal title="Saúde das senhas" onClose={onClose}>
      {error && <p className="error" role="alert">{error}</p>}
      {items && <p className="muted small">{items.length ? `${items.length} entradas pedem atenção.` : 'Nenhum problema encontrado.'}</p>}
      {items?.map((item) => (
        <button key={item.id} className="item" onClick={() => onOpen(item.id)}>
          <span>{item.title || '(sem título)'} <small>{item.username}</small></span>
          <small>{item.problems.join(' · ')}</small>
        </button>
      ))}
    </Modal>
  )
}
