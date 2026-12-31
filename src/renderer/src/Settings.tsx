import { useState } from "react"
import type { AppState } from "../../shared/types"
import { Modal, useAction } from "./ui"
import { Strength } from "./Strength"
import { MergeFile } from "./MergeFile"
import { VaultOptions } from "./VaultOptions"
import { THEMES, type ThemeId } from "../../shared/themes"

export function Settings({
  state,
  refresh,
  onClose,
}: {
  state: AppState
  refresh: () => Promise<void>
  onClose: () => void
}) {
  const { settings, sync } = state
  const [mode, setMode] = useState(settings.authMode)
  const [token, setToken] = useState("")
  const [repo, setRepo] = useState(
    settings.repo?.split("/")[1] ?? "irispass-cofres",
  )
  const [idle, setIdle] = useState(settings.idleMinutes)
  const [clip, setClip] = useState(settings.clipboardSeconds)
  const [note, setNote] = useState("")
  const [current, setCurrent] = useState("")
  const [shortcut, setShortcut] = useState(settings.autotypeShortcut)
  const [confirmType, setConfirmType] = useState(settings.autotypeConfirm)
  const [delay, setDelay] = useState(settings.typingDelay)
  const [next, setNext] = useState("")
  const [repeat, setRepeat] = useState("")
  const { busy, error, run } = useAction()
  const [tab, setTab] = useState("window")

  const tabs: [string, string][] = [
    ["window", "Geral"],
    ["security", "Segurança"],
    ["typing", "Digitação"],
    ["github", "GitHub"],
    ["vaults", "Cofres"],
    ...(state.unlocked
      ? [["current", "Cofre aberto"] as [string, string]]
      : []),
    ["extension", "Extensão"],
  ]

  return (
    <Modal title="Configurações" wide onClose={onClose}>
      <div className="settings">
        <nav>
          {tabs.map(([key, label]) => (
            <button
              key={key}
              className={tab === key ? "tab active" : "tab"}
              onClick={() => {
                setTab(key)
                setNote("")
              }}
            >
              {label}
            </button>
          ))}
        </nav>
        <div className="pane">
          {tab === "window" && (
            <>
              <h3>Tema</h3>
              <div className="themes" role="radiogroup" aria-label="Tema">
                {(Object.keys(THEMES) as ThemeId[]).map((key) => {
                  const t = THEMES[key]
                  return (
                    <button
                      key={key}
                      type="button"
                      role="radio"
                      aria-checked={settings.theme === key}
                      onClick={() =>
                        void run(async () => {
                          await window.api.setTheme(key)
                          await refresh()
                        })
                      }
                    >
                      <span
                        className="swatch"
                        style={{
                          background: t.bg,
                          border: `1px solid ${t.line}`,
                        }}
                      >
                        <i style={{ background: t.text }} />
                        <i style={{ background: t.muted }} />
                        <b style={{ background: t.accent }} />
                      </span>
                      <span>
                        <strong>{t.name}</strong>
                        <br />
                        <small className="muted">{t.hint}</small>
                      </span>
                    </button>
                  )
                })}
              </div>
              <h3>Iris-Pass {state.version}</h3>
              <label className="check">
                <input
                  type="checkbox"
                  checked={settings.checkUpdates}
                  onChange={(e) =>
                    void run(async () => {
                      await window.api.setCheckUpdates(e.target.checked)
                      await refresh()
                    })
                  }
                />
                Verificar atualizações ao abrir
              </label>
              <button
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    setNote("Verificando…")
                    setNote(await window.api.checkUpdates())
                  })
                }
              >
                Verificar agora
              </button>
              <label className="check">
                <input
                  type="checkbox"
                  checked={settings.closeToTray}
                  onChange={(e) =>
                    void run(async () => {
                      await window.api.setStartup(
                        e.target.checked,
                        settings.openAtLogin,
                      )
                      await refresh()
                    })
                  }
                />
                Fechar mantém o app na bandeja
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  checked={settings.openAtLogin}
                  onChange={(e) =>
                    void run(async () => {
                      await window.api.setStartup(
                        settings.closeToTray,
                        e.target.checked,
                      )
                      await refresh()
                    })
                  }
                />
                Iniciar com o Windows (só no app instalado)
              </label>
            </>
          )}
          {tab === "security" && (
            <>
              <label className="check">
                <input
                  type="checkbox"
                  checked={settings.lockOnMinimize}
                  onChange={(e) =>
                    void run(async () => {
                      await window.api.setLockOnMinimize(e.target.checked)
                      await refresh()
                    })
                  }
                />
                Bloquear ao minimizar
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  checked={settings.hideFromCapture}
                  onChange={(e) =>
                    void run(async () => {
                      await window.api.setHideFromCapture(e.target.checked)
                      await refresh()
                    })
                  }
                />
                Não aparecer em transmissões e capturas de tela
              </label>
              <label>
                Bloquear após inatividade (minutos)
                <input
                  type="number"
                  min={1}
                  max={240}
                  value={idle}
                  onChange={(e) => setIdle(Number(e.target.value))}
                />
              </label>
              <label>
                Limpar área de transferência (segundos)
                <input
                  type="number"
                  min={5}
                  max={300}
                  value={clip}
                  onChange={(e) => setClip(Number(e.target.value))}
                />
              </label>
              <button
                onClick={() =>
                  void run(async () => {
                    await window.api.setTimers(idle, clip)
                    await refresh()
                    setNote("Salvo")
                  })
                }
              >
                Salvar tempos
              </button>
            </>
          )}
          {tab === "typing" && (
            <>
              <label>
                Atalho (vazio desliga)
                <input
                  value={shortcut}
                  onChange={(e) => setShortcut(e.target.value)}
                  placeholder="Ctrl+Alt+A"
                />
              </label>
              <label>
                Intervalo entre teclas (ms)
                <input
                  type="number"
                  min={0}
                  max={1000}
                  value={delay}
                  onChange={(e) => setDelay(Number(e.target.value))}
                />
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  checked={confirmType}
                  onChange={(e) => setConfirmType(e.target.checked)}
                />
                Sempre confirmar a conta antes de digitar
              </label>
              <button
                onClick={() =>
                  void run(async () => {
                    await window.api.setTyping({
                      shortcut,
                      confirm: confirmType,
                      delay,
                    })
                    await refresh()
                    setNote("Salvo")
                  })
                }
              >
                Salvar digitação
              </button>
            </>
          )}
          {tab === "github" && (
            <>
              <p className="muted small">
                {settings.repo
                  ? `Conectado a ${settings.repo}. ${sync.message}`
                  : "Os cofres vão criptografados para um repositório privado seu."}
              </p>
              <label>
                Login
                <select
                  value={mode}
                  onChange={(e) => setMode(e.target.value as "gh" | "token")}
                >
                  <option value="gh">Usar o login do GitHub CLI (gh)</option>
                  <option value="token">Colar um token</option>
                </select>
              </label>
              {mode === "token" && (
                <label>
                  Token
                  <input
                    type="password"
                    value={token}
                    onChange={(e) => setToken(e.target.value)}
                  />
                </label>
              )}
              <label>
                Repositório
                <input value={repo} onChange={(e) => setRepo(e.target.value)} />
              </label>
              <div className="row">
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      await window.api.connectGitHub(mode, token, repo)
                      setToken("")
                      await refresh()
                    })
                  }
                >
                  {busy
                    ? "Conectando…"
                    : settings.repo
                      ? "Reconectar"
                      : "Conectar"}
                </button>
                {settings.repo && (
                  <button
                    className="ghost"
                    onClick={() =>
                      void run(async () => {
                        await window.api.disconnectGitHub()
                        await refresh()
                      })
                    }
                  >
                    Desconectar
                  </button>
                )}
              </div>
            </>
          )}
          {tab === "vaults" && (
            <>
              <p className="muted small">
                Marque os que vão para o GitHub. Remover leva o arquivo para a
                Lixeira do Windows.
              </p>
              {state.vaults.map((v) => (
                <div className="line" key={v.name}>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={v.cloud}
                      onChange={(e) =>
                        void run(async () => {
                          await window.api.setCloud(v.name, e.target.checked)
                          await refresh()
                        })
                      }
                    />
                    {v.name}
                  </label>
                  <button
                    className="danger"
                    onClick={() =>
                      void run(async () => {
                        await window.api.removeVault(v.name)
                        await refresh()
                      })
                    }
                  >
                    Remover
                  </button>
                </div>
              ))}
              {state.removed.length > 0 && (
                <h3>Removidos deste PC, ainda no GitHub</h3>
              )}
              {state.removed.map((name) => (
                <div className="line" key={name}>
                  <span>{name}</span>
                  <button
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        await window.api.restoreVault(name)
                        await refresh()
                      })
                    }
                  >
                    Baixar de volta
                  </button>
                </div>
              ))}
            </>
          )}
          {tab === "current" && state.unlocked && (
            <>
              <h3>Senha mestra de "{state.unlocked}"</h3>
              <label>
                Senha atual
                <input
                  type="password"
                  value={current}
                  onChange={(e) => setCurrent(e.target.value)}
                />
              </label>
              <label>
                Nova senha
                <input
                  type="password"
                  value={next}
                  onChange={(e) => setNext(e.target.value)}
                />
              </label>
              <Strength password={next} />
              <label>
                Repita a nova senha
                <input
                  type="password"
                  value={repeat}
                  onChange={(e) => setRepeat(e.target.value)}
                />
              </label>
              <button
                disabled={busy || !next}
                onClick={() =>
                  void run(async () => {
                    setNote("")
                    if (next !== repeat)
                      throw new Error("As senhas não conferem")
                    await window.api.changePassword(current, next)
                    setCurrent("")
                    setNext("")
                    setRepeat("")
                    await refresh()
                    setNote("Senha mestra trocada")
                  })
                }
              >
                Trocar senha
              </button>
              <h3>Importar e exportar</h3>
              <p className="muted small">
                CSV do KeePassXC, Chrome, Edge, Firefox ou Bitwarden.
              </p>
              <div className="row">
                <button
                  onClick={() =>
                    void run(async () =>
                      setNote((await window.api.importCsv()) ?? ""),
                    )
                  }
                >
                  Importar CSV
                </button>
                <button
                  onClick={() =>
                    void run(async () =>
                      setNote((await window.api.exportCsv()) ?? ""),
                    )
                  }
                >
                  Exportar CSV
                </button>
              </div>
              <VaultOptions key={state.unlocked} refresh={refresh} />
              <MergeFile refresh={refresh} />
            </>
          )}
          {tab === "extension" && (
            <>
              <p className="muted small">
                Registra a ponte entre o navegador e o app. Depois carregue a
                extensão (veja o README).
              </p>
              <button
                onClick={() =>
                  void run(async () =>
                    setNote(await window.api.installExtensionBridge()),
                  )
                }
              >
                Instalar integração
              </button>
            </>
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {note && (
            <p className="muted small" role="status">
              {note}
            </p>
          )}
        </div>
      </div>
    </Modal>
  )
}
