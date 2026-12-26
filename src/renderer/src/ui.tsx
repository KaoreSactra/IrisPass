import { useCallback, useState, type ReactNode } from 'react'

export const errorText = (error: unknown): string =>
  (error instanceof Error ? error.message : String(error)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

/** Executa uma ação assíncrona mostrando erro e estado de espera. */
export function useAction(): { busy: boolean; error: string; run: (task: () => Promise<unknown>) => Promise<boolean> } {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const run = useCallback(async (task: () => Promise<unknown>) => {
    setBusy(true)
    setError('')
    try {
      await task()
      return true
    } catch (e) {
      setError(errorText(e))
      return false
    } finally {
      setBusy(false)
    }
  }, [])
  return { busy, error, run }
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
        <header>
          <h2>{title}</h2>
          <button className="ghost" onClick={onClose} autoFocus>Fechar</button>
        </header>
        {children}
      </div>
    </div>
  )
}
