import { useEffect, useState, type FormEvent } from 'react'
import type { Attribute, EntryData, GenOptions, GroupInfo, HistoryItem, PhraseOptions, Totp } from '../../shared/types'
import { useAction } from './ui'
import { Strength } from './Strength'
import { ICONS } from '../../shared/icons'

interface Props { initial: EntryData; groups: GroupInfo[]; onSaved: (id: string) => Promise<void>; onDeleted: () => Promise<void>; onRestored: () => Promise<void>; onQr: () => void }

const SETS = [['upper', 'A-Z'], ['lower', 'a-z'], ['digits', '0-9'], ['symbols', '!@#']] as const

export function EntryEditor({ initial, groups, onSaved, onDeleted, onRestored, onQr }: Props) {
  const [data, setData] = useState(initial)
  const [visible, setVisible] = useState(false)
  const [generator, setGenerator] = useState(false)
  const [options, setOptions] = useState<GenOptions>({ length: 20, upper: true, lower: true, digits: true, symbols: true, excludeSimilar: true, symbolSet: '!@#$%&*' })
  const [code, setCode] = useState<Totp | null>(null)
  const [note, setNote] = useState('')
  const [removing, setRemoving] = useState(false)
  const [dropping, setDropping] = useState('')
  const { busy, error, run } = useAction()
  const id = initial.id
  const [icon, setIcon] = useState<number | null>(null)
  useEffect(() => {
    void window.api.genOptions().then(({ chars, words }) => { setOptions(chars); setPhrase(words) })
  }, [])
  const [mode, setMode] = useState<'chars' | 'words'>('chars')
  const [phrase, setPhrase] = useState<PhraseOptions>({ words: 6, separator: '-', capitalize: false, number: false })
  const [versions, setVersions] = useState<HistoryItem[] | null>(null)
  const setUrl = (index: number, value: string) => set('urls', data.urls.map((u, i) => (i === index ? value : u)))
  const setAttribute = (index: number, patch: Partial<Attribute>) =>
    set('attributes', data.attributes.map((a, i) => (i === index ? { ...a, ...patch } : a)))
  const [tagText, setTagText] = useState(initial.tags.join(', '))
  const [files, setFiles] = useState(initial.attachments)

  useEffect(() => {
    if (!id || !initial.otp) return
    const tick = () => void window.api.totp(id).then(setCode, () => setCode(null))
    tick()
    const timer = setInterval(tick, 1000)
    return () => clearInterval(timer)
  }, [id, initial.otp])

  const set = <K extends keyof EntryData>(key: K, value: EntryData[K]) => { setData({ ...data, [key]: value }); setNote('') }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    void run(async () => {
      await onSaved(await window.api.saveEntry({ ...data, iconId: icon, tags: tagText.split(',') }))
      setNote('Salvo')
    })
  }

  const copy = (field: 'username' | 'password' | 'totp') => void run(async () => {
    await window.api.copy(id!, field)
    setNote('Copiado. A área de transferência será limpa em instantes.')
  })

  const generate = (next: GenOptions) => {
    setOptions(next)
    void run(async () => {
      const password = await window.api.generate(next)
      setData((d) => ({ ...d, password }))
      setVisible(true)
    })
  }

  const generatePhrase = (next: PhraseOptions) => {
    setPhrase(next)
    void run(async () => {
      const password = await window.api.passphrase(next)
      setData((d) => ({ ...d, password }))
      setVisible(true)
    })
  }

  return (
    <form className="editor" onSubmit={submit}>
      <label>Título<input value={data.title} onChange={(e) => set('title', e.target.value)} autoFocus={!id} required /></label>
      <label>Usuário
        <span className="field">
          <input value={data.username} onChange={(e) => set('username', e.target.value)} />
          {id && <button type="button" onClick={() => copy('username')}>Copiar</button>}
        </span>
      </label>
      <label>Senha
        <span className="field">
          <input className="mono" type={visible ? 'text' : 'password'} value={data.password} onChange={(e) => set('password', e.target.value)} />
          <button type="button" onClick={() => setVisible(!visible)}>{visible ? 'Ocultar' : 'Ver'}</button>
          <button type="button" onClick={() => { setGenerator(!generator); if (!generator && !data.password) generate(options) }}>Gerar</button>
          {id && <button type="button" onClick={() => copy('password')}>Copiar</button>}
        </span>
      </label>
      <Strength password={data.password} />
      {generator && (
        <fieldset className="generator">
          <label>Tipo
            <select value={mode} onChange={(e) => {
              const next = e.target.value as 'chars' | 'words'
              setMode(next)
              if (next === 'words') generatePhrase(phrase)
              else generate(options)
            }}>
              <option value="chars">Caracteres</option>
              <option value="words">Frase-senha</option>
            </select>
          </label>
          {mode === 'words' ? (
            <>
              <label>Palavras: {phrase.words}
                <input type="range" min={3} max={12} value={phrase.words} onChange={(e) => generatePhrase({ ...phrase, words: Number(e.target.value) })} />
              </label>
              <label>Separador<input maxLength={3} size={4} value={phrase.separator} onChange={(e) => generatePhrase({ ...phrase, separator: e.target.value })} /></label>
              <label className="check"><input type="checkbox" checked={phrase.capitalize} onChange={(e) => generatePhrase({ ...phrase, capitalize: e.target.checked })} />Iniciais maiúsculas</label>
              <label className="check"><input type="checkbox" checked={phrase.number} onChange={(e) => generatePhrase({ ...phrase, number: e.target.checked })} />Um número</label>
              <button type="button" onClick={() => generatePhrase(phrase)}>Outra</button>
              <small className="muted">Cerca de {Math.round(phrase.words * 12.9)} bits, palavras em inglês (lista EFF).</small>
            </>
          ) : (
          <>
          <label>Tamanho: {options.length}
            <input type="range" min={8} max={64} value={options.length} onChange={(e) => generate({ ...options, length: Number(e.target.value) })} />
          </label>
          {SETS.map(([key, label]) => (
            <label key={key} className="check">
              <input type="checkbox" checked={options[key]} onChange={(e) => generate({ ...options, [key]: e.target.checked })} />{label}
            </label>
          ))}
          <label className="check"><input type="checkbox" checked={options.excludeSimilar} onChange={(e) => generate({ ...options, excludeSimilar: e.target.checked })} />Sem parecidos (l 1 I O 0)</label>
          {options.symbols && <label>Símbolos<input value={options.symbolSet} onChange={(e) => generate({ ...options, symbolSet: e.target.value })} /></label>}
          <button type="button" onClick={() => generate(options)}>Outra</button>
          </>
          )}
        </fieldset>
      )}
      <label>Site
        <span className="field">
          <input value={data.url} onChange={(e) => set('url', e.target.value)} placeholder="https://exemplo.com" />
          {id && (
            <button type="button" disabled={busy || !data.url || data.url !== initial.url} title="Salve antes se mudou o site"
              onClick={() => void run(async () => { await window.api.entryAction(id, 'favicon'); setNote('Favicon baixado') })}>Baixar favicon</button>
          )}
        </span>
      </label>
      {data.urls.map((url, i) => (
        <span className="field" key={i}>
          <input aria-label={`URL adicional ${i + 1}`} value={url} onChange={(e) => setUrl(i, e.target.value)} placeholder="https://outro-endereco.com" />
          <button type="button" className="ghost danger" onClick={() => set('urls', data.urls.filter((_, j) => j !== i))}>Remover</button>
        </span>
      ))}
      <button type="button" className="ghost add" onClick={() => set('urls', [...data.urls, ''])}>+ Adicionar URL</button>
      <label>TOTP (chave ou URI otpauth://)<input type="password" value={data.otp} onChange={(e) => set('otp', e.target.value)} /></label>
      {code && (
        <div className="totp">
          <span className="mono">{code.code}</span><small className="muted">{code.remaining}s</small>
          <button type="button" onClick={() => copy('totp')}>Copiar código</button>
          <button type="button" onClick={onQr}>QR code</button>
        </div>
      )}
      <label>Grupo
        <select value={data.groupId} onChange={(e) => set('groupId', e.target.value)}>
          {groups.map((g) => <option key={g.id} value={g.id}>{'\u00a0\u00a0'.repeat(g.depth)}{g.name}</option>)}
        </select>
      </label>
      <label>Etiquetas (separadas por vírgula)<input value={tagText} onChange={(e) => { setTagText(e.target.value); setNote('') }} /></label>
      <label>Expira em (vazio: nunca)
        <input type="date" value={data.expires === null ? '' : new Date(data.expires).toLocaleDateString('sv-SE')}
          onChange={(e) => set('expires', e.target.value ? new Date(`${e.target.value}T00:00:00`).getTime() : null)} />
      </label>
      {data.attributes.map((attribute, i) => (
        <span className="field" key={i}>
          <input aria-label="Nome do atributo" placeholder="Nome" value={attribute.name} onChange={(e) => setAttribute(i, { name: e.target.value })} />
          <input aria-label="Valor do atributo" placeholder="Valor" type={attribute.protected ? 'password' : 'text'} value={attribute.value}
            onChange={(e) => setAttribute(i, { value: e.target.value })} />
          <label className="check"><input type="checkbox" checked={attribute.protected} onChange={(e) => setAttribute(i, { protected: e.target.checked })} />oculto</label>
          <button type="button" className="ghost danger" onClick={() => set('attributes', data.attributes.filter((_, j) => j !== i))}>Remover</button>
        </span>
      ))}
      <button type="button" className="ghost add" onClick={() => set('attributes', [...data.attributes, { name: '', value: '', protected: false }])}>+ Adicionar atributo</button>
      <div className="row">
        <label>Ícone
          <select value={icon ?? initial.iconId ?? 'site'} onChange={(e) => { setIcon(e.target.value === 'site' ? null : Number(e.target.value)); setNote('') }}>
            {initial.iconId === null && <option value="site">Ícone do site</option>}
            {initial.iconId !== null && !ICONS.some(([n]) => n === initial.iconId) && <option value={initial.iconId}>Ícone {initial.iconId}</option>}
            {ICONS.map(([n, emoji, name]) => <option key={n} value={n}>{emoji} {name}</option>)}
          </select>
        </label>
        <label>Cor
          <span className="field">
            <input type="color" value={data.color || '#6c8cff'} onChange={(e) => set('color', e.target.value)} />
            {data.color && <button type="button" className="ghost" onClick={() => set('color', '')}>Sem cor</button>}
          </span>
        </label>
      </div>
      <label className="check"><input type="checkbox" checked={data.autotype} onChange={(e) => set('autotype', e.target.checked)} />Oferecer na digitação automática global</label>
      <label>Sequência de digitação (vazio: padrão)
        <input className="mono" value={data.sequence} onChange={(e) => set('sequence', e.target.value)} placeholder="{USERNAME}{TAB}{PASSWORD}{ENTER}" />
      </label>
      {data.windows.map((title, i) => (
        <span className="field" key={i}>
          <input aria-label="Título da janela" value={title} placeholder="Título da janela, aceita *"
            onChange={(e) => set('windows', data.windows.map((w, j) => (j === i ? e.target.value : w)))} />
          <button type="button" className="ghost danger" onClick={() => set('windows', data.windows.filter((_, j) => j !== i))}>Remover</button>
        </span>
      ))}
      <button type="button" className="ghost add" onClick={() => set('windows', [...data.windows, ''])}>+ Associar janela</button>
      <label>Notas<textarea rows={4} value={data.notes} onChange={(e) => set('notes', e.target.value)} /></label>
      {id && (
        <div className="attachments">
          <span className="muted small">Anexos (salvos na hora)</span>
          {files.map((file) => (
            <div className="row" key={file.name}>
              <span className="file">{file.name} <small className="muted">{Math.max(1, Math.round(file.size / 1024))} KB</small></span>
              <button type="button" onClick={() => void run(() => window.api.saveAttachment(id, file.name))}>Exportar</button>
              <button type="button" className="ghost danger" onClick={() => {
                if (dropping !== file.name) return setDropping(file.name)
                void run(async () => setFiles(await window.api.removeAttachment(id, file.name)))
              }}>{dropping === file.name ? 'Confirmar' : 'Remover'}</button>
            </div>
          ))}
          <button type="button" disabled={busy} onClick={() => void run(async () => setFiles(await window.api.addAttachment(id)))}>Anexar arquivo…</button>
        </div>
      )}
      {id && (
        <div className="attachments">
          <button type="button" className="ghost add" onClick={() => void run(async () => setVersions(versions ? null : await window.api.history(id)))}>
            {versions ? 'Ocultar histórico' : 'Ver histórico'}
          </button>
          {versions && !versions.length && <span className="muted small">Sem versões anteriores.</span>}
          {versions?.map((v) => (
            <div className="row" key={v.index}>
              <span className="file">{new Date(v.date).toLocaleString('pt-BR')} <small className="muted">{v.title} · {v.username}</small></span>
              <button type="button" disabled={busy} onClick={() => void run(async () => { await window.api.restoreHistory(id, v.index); await onRestored() })}>Restaurar</button>
            </div>
          ))}
        </div>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      {note && <p className="muted small" role="status">{note}</p>}
      <div className="row">
        <button className="primary" disabled={busy}>Salvar</button>
        {id && (
          <button type="button" className="ghost danger" onClick={() => {
            if (!removing) return setRemoving(true)
            void run(async () => { await window.api.deleteEntry(id); await onDeleted() })
          }}>{removing ? 'Confirmar exclusão' : groups.some((g) => g.id === initial.groupId && g.recycle) ? 'Excluir de vez' : 'Excluir'}</button>
        )}
      </div>
    </form>
  )
}
