import { useCallback, useEffect, useState } from "react"
import type { AppState } from "../../shared/types"
import { LockScreen } from "./LockScreen"
import { Vault } from "./Vault"
import { Settings } from "./Settings"
import { KeyRound } from "lucide-react"
import { Backdrop } from "./Backdrop"
import { Picker, type PickerData } from "./Picker"

export function App() {
  const [state, setState] = useState<AppState | null>(null)
  const [version, setVersion] = useState(0)
  const [settings, setSettings] = useState(false)
  /** Cofre escolhido para desbloquear enquanto outro está aberto ('' = criar ou importar). */
  const [opening, setOpening] = useState<string | null>(null)
  const [picker, setPicker] = useState<PickerData | null>(null)

  useEffect(
    () =>
      window.onMenu((command, value) => {
        if (command === "picker") setPicker(JSON.parse(value) as PickerData)
      }),
    [],
  )

  const refresh = useCallback(async () => {
    setState(await window.api.state())
    setVersion((v) => v + 1)
  }, [])

  useEffect(() => {
    void refresh()
    return window.onChanged(() => void refresh())
  }, [refresh])

  const go = useCallback(
    (name: string) => {
      if (!state?.vaults.find((v) => v.name === name)?.open)
        return setOpening(name)
      setOpening(null)
      void window.api.select(name)
    },
    [state],
  )

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.ctrlKey || !state?.unlocked) return
      const open = state.vaults.filter((v) => v.open).map((v) => v.name)
      const number = Number(e.key)
      if (number >= 1 && number <= state.vaults.length)
        go(state.vaults[number - 1]!.name)
      else if (e.key === "Tab")
        go(
          open[
            (open.indexOf(state.unlocked) +
              (e.shiftKey ? open.length - 1 : 1)) %
              open.length
          ]!,
        )
      else if (e.key.toLowerCase() === "l")
        void window.api.lock(e.shiftKey ? null : state.unlocked)
      else return
      e.preventDefault()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [state, go])

  // Ao bloquear, a escolha de conta aberta some junto.
  useEffect(() => {
    if (!state?.unlocked) setPicker(null)
  }, [state?.unlocked])

  const theme = state?.settings.theme
  useEffect(() => {
    if (theme) document.documentElement.dataset.theme = theme
  }, [theme])

  if (!state) return null
  const open = () => setSettings(true)
  return (
    <>
      <Backdrop theme={state.settings.theme} />
      <div className="titlebar">
        <KeyRound size={14} />
        <span>Iris-Pass{state.unlocked ? ` — ${state.unlocked}` : ""}</span>
      </div>
      {state.unlocked && opening === null ? (
        <Vault
          key={state.unlocked}
          version={version}
          sync={state.sync}
          vaults={state.vaults}
          onOpen={go}
          onAdd={() => setOpening("")}
          onSettings={open}
        />
      ) : (
        <LockScreen
          key={opening ?? ""}
          state={state}
          refresh={async () => {
            await refresh()
            setOpening(null)
          }}
          onSettings={open}
          preferred={opening || state.lastVault}
          onCancel={state.unlocked ? () => setOpening(null) : undefined}
        />
      )}
      {picker && (
        <Picker
          data={picker}
          onDone={(id) => {
            setPicker(null)
            void window.api.pickType(id)
          }}
        />
      )}
      {settings && (
        <Settings
          state={state}
          refresh={refresh}
          onClose={() => setSettings(false)}
        />
      )}
    </>
  )
}
