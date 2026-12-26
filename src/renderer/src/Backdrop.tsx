import { useEffect, useRef } from 'react'
import './ceu-pintado.js'
import type { ThemeId } from '../../shared/themes'

declare global {
  interface Window { CeuPintado?: { pintar(element: Element, palette?: string): void } }
}

/** Arte de fundo de cada tema. É decorativa: não recebe cliques nem é lida por leitores de tela. */
export function Backdrop({ theme }: { theme: ThemeId }) {
  const sky = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (theme === 'ceu' && sky.current) window.CeuPintado?.pintar(sky.current, 'crepusculo')
  }, [theme])

  if (theme === 'ceu') return <div ref={sky} className="backdrop sky" data-ceu="crepusculo" data-semente="7" aria-hidden="true" />
  if (theme === 'cyber') return <div className="backdrop hud" aria-hidden="true"><i /><i /><i /><i /><b /></div>
  if (theme === 'cosmico') return (
    <svg className="backdrop astro" viewBox="0 0 400 400" aria-hidden="true">
      <circle cx="270" cy="200" r="120" fill="#ff6a2b" opacity=".16" />
      <circle cx="270" cy="200" r="120" fill="none" stroke="#ffb547" strokeWidth="2" strokeDasharray="90 14 160 22" opacity=".5" />
      <ellipse cx="270" cy="200" rx="190" ry="52" fill="none" stroke="rgb(243 230 207 / .28)" transform="rotate(-18 270 200)" />
    </svg>
  )
  if (theme === 'luar') return (
    <svg className="backdrop moon" viewBox="0 0 200 200" aria-hidden="true">
      <path d="M128 14c-52 6-90 44-92 91-2 48 37 87 88 82 22-2 40-12 53-26-60 16-112-20-108-70 3-37 27-65 59-77z" fill="#fff" />
      {[[40, 38, 11], [22, 92, 6], [62, 14, 5], [172, 60, 8]].map(([x, y, r]) => (
        <path key={`${x}-${y}`} fill="#c7a252" d={`M${x} ${y! - r!}q1 ${r! - 1} ${r} ${r}q${1 - r!} 1 ${-r!} ${r}q-1 ${1 - r!} ${-r!} ${-r!}q${r! - 1} -1 ${r} ${-r!}z`} />
      ))}
    </svg>
  )
  return null
}
