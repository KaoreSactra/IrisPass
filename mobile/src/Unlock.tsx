import { useState } from "react"
import * as vault from "../../src/main/vault"
import { config, persist } from "../../src/main/store"
import { disconnect, syncNow, syncStatus } from "../../src/main/sync"
import { writeFileSync, flush } from "./shims/fs"
import type { Run } from "./App"

export function Unlock({ run, busy, autofill = false }: { run: Run; busy: boolean; autofill?: boolean }) {
  const names = vault.localVaults()
  const [chosen, setChosen] = useState(config().lastVault ?? "")
  const [password, setPassword] = useState("")
  const name = names.includes(chosen) ? chosen : (names[0] ?? "")
  const keyFile = config().keyFiles[name]

  const loadKeyFile = (file: File | undefined): void =>
    void run(async () => {
      if (!file) return
      const path = `/data/keys/${name}`
      writeFileSync(path, new Uint8Array(await file.arrayBuffer()))
      config().keyFiles[name] = path
      persist()
      await flush()
    })

  return (
    <form
      className="screen center m-lock"
      onSubmit={(e) => {
        e.preventDefault()
        void run(async () => {
          await vault.unlock(name, password, keyFile ?? null)
          setPassword("")
          await flush()
          if (!autofill) void syncNow()
        })
      }}
    >
      <img className="m-logo" src="logo.png" alt="" />
      <h1>Iris-Pass</h1>
      {names.length === 0 ? (
        <p className="muted">
          Nenhum cofre baixado ainda. {syncStatus().message}
        </p>
      ) : (
        <>
          <label>
            Cofre
            <select value={name} onChange={(e) => setChosen(e.target.value)}>
              {names.map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
          <label>
            Senha mestra
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          <label>
            {keyFile
              ? "Arquivo-chave guardado (toque para trocar)"
              : "Arquivo-chave (se o cofre usar)"}
            <input
              type="file"
              onChange={(e) => loadKeyFile(e.target.files?.[0])}
            />
          </label>
          {keyFile && (
            <button
              type="button"
              className="ghost"
              onClick={() =>
                void run(async () => {
                  delete config().keyFiles[name]
                  persist()
                  await flush()
                })
              }
            >
              Não usar arquivo-chave
            </button>
          )}
          <button className="primary" disabled={busy}>
            {busy ? "Abrindo…" : "Desbloquear"}
          </button>
        </>
      )}
      {!autofill && (
        <>
          <button type="button" disabled={busy} onClick={() => void run(syncNow)}>
            Sincronizar agora
          </button>
          <button
            type="button"
            className="ghost"
            onClick={() =>
              void run(async () => {
                disconnect()
                await flush()
              })
            }
          >
            Desconectar do GitHub
          </button>
        </>
      )}
    </form>
  )
}
