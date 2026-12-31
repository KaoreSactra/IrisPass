import { useEffect, useState, type FormEvent } from 'react'
import type { Attribute, EntryData, GenOptions, GroupInfo, HistoryItem, PhraseOptions, Totp } from '../../shared/types'
import { useAction } from './ui'
import { Strength } from './Strength'
import { ICONS } from '../../shared/icons'
import { Avatar } from './Avatar'
import { Copy, Dices, ExternalLink, Eye, EyeOff, ImageDown, Keyboard, Paperclip, Plus, QrCode as QrIcon, Trash2, User, X } from 'lucide-react'

interface Props { initial: EntryData; groups: GroupInfo[]; onSaved: (id: string) => Promise<void>; onDeleted: () => Promise<void>; onRestored: () => Promise<void>; onQr: () => void; image: string | null }

const SETS = [['upper', 'A-Z'], ['lower', 'a-z'], ['digits', '0-9'], ['symbols', '!@#']] as const

export function EntryEditor({ initial, groups, onSaved, onDeleted, onRestored, onQr, image }: Props) {
  const [data, setData] = useState(initial)
  const [visible, setVisible] = useState(false)
  const [showRecovery, setShowRecovery] = useState(false)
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

  const copy = (field: 'username' | 'password' | 'totp' | 'recovery') => void run(async () => {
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

  const groupName = groups.find((g) => g.id === data.groupId)
  const action = (name: 'autotype' | 'openUrl') => void run(() => window.api.entryAction(id!, name))

  return (
    <form className="editor" onSubmit={submit}>
      <header className="hero">
        <Avatar title={data.title} image={icon === null ? image : null} icon={icon ?? initial.iconId ?? 0} large />
        <div>
          <input className="title" aria-label="Título" placeholder="Título da entrada" value={data.title} onChange={(e) => set('title', e.target.value)} autoFocus={!id} required />
          <span className="muted small">{groupName?.depth ? groupName.name : 'Raiz'}{id ? '' : ' · nova entrada'}</span>
        </div>
      </header>

      {id && (
        <div className="quick">
          <button type="button" onClick={() => copy('username')}><User size={15} />Copiar usuário</button>
          <button type="button" onClick={() => copy('password')}><Copy size={15} />Copiar senha</button>
          <button type="button" onClick={() => action('autotype')}><Keyboard size={15} />Digitar</button>
          <button type="button" disabled={!initial.url} onClick={() => action('openUrl')}><ExternalLink size={15} />Abrir site</button>
        </div>
      )}

      <section className="card">
        <label>Usuário<input value={data.username} onChange={(e) => set('username', e.target.value)} /></label>
        <label>Senha
          <span className="field">
            <input className="mono" type={visible ? 'text' : 'password'} value={data.password} onChange={(e) => set('password', e.target.value)} />
            <button type="button" className="square" title={visible ? 'Ocultar' : 'Ver'} onClick={() => setVisible(!visible)}>{visible ? <EyeOff size={16} /> : <Eye size={16} />}</button>
            <button type="button" className="square" title="Gerar senha" onClick={() => { setGenerator(!generator); if (!generator && !data.password) generate(options) }}><Dices size={16} /></button>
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
              <button type="button" className="square" disabled={busy || !data.url || data.url !== initial.url} title="Baixar favicon (salve antes se mudou o site)"
                onClick={() => void run(async () => { await window.api.entryAction(id, 'favicon'); setNote('Favicon baixado') })}><ImageDown size={16} /></button>
            )}
          </span>
        </label>
        {data.urls.map((url, i) => (
          <span className="field" key={i}>
            <input aria-label={`URL adicional ${i + 1}`} value={url} onChange={(e) => setUrl(i, e.target.value)} placeholder="https://outro-endereco.com" />
            <button type="button" className="square danger" title="Remover" onClick={() => set('urls', data.urls.filter((_, j) => j !== i))}><X size={15} /></button>
          </span>
        ))}
        <button type="button" className="link" onClick={() => set('urls', [...data.urls, ''])}><Plus size={14} />Adicionar URL</button>
      </section>

      <section className="card">
        <label>TOTP (chave ou URI otpauth://)<input type="password" value={data.otp} onChange={(e) => set('otp', e.target.value)} /></label>
        {code && (
          <div className="totp">
            <span className="mono">{code.code}</span><small className="muted">{code.remaining}s</small>
            <button type="button" onClick={() => copy('totp')}><Copy size={15} />Copiar</button>
            <button type="button" onClick={onQr}><QrIcon size={15} />QR code</button>
          </div>
        )}
      </section>

      <section className="card">
        <label>Códigos de recuperação da conta
          <textarea rows={4} className={data.recovery && !showRecovery ? 'mono masked' : 'mono'} spellCheck={false} placeholder="Um código por linha"
            value={data.recovery} onChange={(e) => set('recovery', e.target.value)} />
        </label>
        {data.recovery && (
          <span className="field">
            <button type="button" onClick={() => setShowRecovery(!showRecovery)}>{showRecovery ? <EyeOff size={15} /> : <Eye size={15} />}{showRecovery ? 'Ocultar' : 'Ver'}</button>
            {id && <button type="button" disabled={data.recovery !== initial.recovery} title="Salve antes se mudou os códigos" onClick={() => copy('recovery')}><Copy size={15} />Copiar</button>}
          </span>
        )}
      </section>

      <section className="card">
        <label>Notas<textarea rows={4} value={data.notes} onChange={(e) => set('notes', e.target.value)} /></label>
      </section>

      <section className="card grid">
        <label>Grupo
          <select value={data.groupId} onChange={(e) => set('groupId', e.target.value)}>
            {groups.map((g) => <option key={g.id} value={g.id}>{'\u00a0\u00a0'.repeat(g.depth)}{g.name}</option>)}
          </select>
        </label>
        <label>Expira em (vazio: nunca)
          <input type="date" value={data.expires === null ? '' : new Date(data.expires).toLocaleDateString('sv-SE')}
            onChange={(e) => set('expires', e.target.value ? new Date(`${e.target.value}T00:00:00`).getTime() : null)} />
        </label>
        <label className="wide">Etiquetas (separadas por vírgula)<input value={tagText} onChange={(e) => { setTagText(e.target.value); setNote('') }} /></label>
        <label>Ícone
          <select value={icon ?? initial.iconId ?? 'site'} onChange={(e) => { setIcon(e.target.value === 'site' ? null : Number(e.target.value)); setNote('') }}>
            {initial.iconId === null && <option value="site">Ícone do site</option>}
            {initial.iconId !== null && !ICONS.some(([n]) => n === initial.iconId) && <option value={initial.iconId}>Ícone {initial.iconId}</option>}
            {ICONS.map(([n, emoji, name]) => <option key={n} value={n}>{emoji} {name}</option>)}
          </select>
        </label>
        <label>Cor
          <span className="field">
            <input type="color" value={data.color || '#b79ad9'} onChange={(e) => set('color', e.target.value)} />
            {data.color && <button type="button" onClick={() => set('color', '')}>Sem cor</button>}
          </span>
        </label>
      </section>

      <details className="card" open={initial.sequence !== '' || initial.windows.length > 0}>
        <summary>Digitação automática</summary>
        <label className="check"><input type="checkbox" checked={data.autotype} onChange={(e) => set('autotype', e.target.checked)} />Oferecer no atalho global</label>
        <label>Sequência (vazio: padrão)
          <input className="mono" value={data.sequence} onChange={(e) => set('sequence', e.target.value)} placeholder="{USERNAME}{TAB}{PASSWORD}{ENTER}" />
        </label>
        {data.windows.map((title, i) => (
          <span className="field" key={i}>
            <input aria-label="Título da janela" value={title} placeholder="Título da janela, aceita *"
              onChange={(e) => set('windows', data.windows.map((w, j) => (j === i ? e.target.value : w)))} />
            <button type="button" className="square danger" title="Remover" onClick={() => set('windows', data.windows.filter((_, j) => j !== i))}><X size={15} /></button>
          </span>
        ))}
        <button type="button" className="link" onClick={() => set('windows', [...data.windows, ''])}><Plus size={14} />Associar janela</button>
      </details>

      <details className="card" open={initial.attributes.length > 0}>
        <summary>Atributos {data.attributes.length > 0 && <small>{data.attributes.length}</small>}</summary>
        {data.attributes.map((attribute, i) => (
          <span className="field" key={i}>
            <input aria-label="Nome do atributo" placeholder="Nome" value={attribute.name} onChange={(e) => setAttribute(i, { name: e.target.value })} />
            <input aria-label="Valor do atributo" placeholder="Valor" type={attribute.protected ? 'password' : 'text'} value={attribute.value}
              onChange={(e) => setAttribute(i, { value: e.target.value })} />
            <label className="check"><input type="checkbox" checked={attribute.protected} onChange={(e) => setAttribute(i, { protected: e.target.checked })} />oculto</label>
            <button type="button" className="square danger" title="Remover" onClick={() => set('attributes', data.attributes.filter((_, j) => j !== i))}><X size={15} /></button>
          </span>
        ))}
        <button type="button" className="link" onClick={() => set('attributes', [...data.attributes, { name: '', value: '', protected: false }])}><Plus size={14} />Adicionar atributo</button>
      </details>

      {id && (
        <details className="card" open={initial.attachments.length > 0}>
          <summary>Anexos {files.length > 0 && <small>{files.length}</small>}</summary>
          {files.map((file) => (
            <div className="line" key={file.name}>
              <span>{file.name} <small className="muted">{Math.max(1, Math.round(file.size / 1024))} KB</small></span>
              <button type="button" onClick={() => void run(() => window.api.saveAttachment(id, file.name))}>Exportar</button>
              <button type="button" className="danger" onClick={() => {
                if (dropping !== file.name) return setDropping(file.name)
                void run(async () => setFiles(await window.api.removeAttachment(id, file.name)))
              }}>{dropping === file.name ? 'Confirmar' : 'Remover'}</button>
            </div>
          ))}
          <button type="button" className="link" disabled={busy} onClick={() => void run(async () => setFiles(await window.api.addAttachment(id)))}><Paperclip size={14} />Anexar arquivo (salva na hora)</button>
        </details>
      )}

      {id && (
        <details className="card" onToggle={(e) => { if (e.currentTarget.open && !versions) void run(async () => setVersions(await window.api.history(id))) }}>
          <summary>Histórico</summary>
          {versions && !versions.length && <span className="muted small">Sem versões anteriores.</span>}
          {versions?.map((v) => (
            <div className="line" key={v.index}>
              <span>{new Date(v.date).toLocaleString('pt-BR')} <small className="muted">{v.title} · {v.username}</small></span>
              <button type="button" disabled={busy} onClick={() => void run(async () => { await window.api.restoreHistory(id, v.index); await onRestored() })}>Restaurar</button>
            </div>
          ))}
        </details>
      )}

      <footer className="savebar">
        <button className="primary" disabled={busy}>Salvar</button>
        {error ? <span className="error" role="alert">{error}</span> : <span className="muted small grow" role="status">{note}</span>}
        {id && (
          <button type="button" className="danger" onClick={() => {
            if (!removing) return setRemoving(true)
            void run(async () => { await window.api.deleteEntry(id); await onDeleted() })
          }}><Trash2 size={15} />{removing ? 'Confirmar exclusão' : groups.some((g) => g.id === initial.groupId && g.recycle) ? 'Excluir de vez' : 'Excluir'}</button>
        )}
      </footer>
    </form>
  )
}
