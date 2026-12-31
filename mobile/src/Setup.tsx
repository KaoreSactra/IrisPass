import { useState } from "react"
import { connect } from "../../src/main/github"
import { syncNow } from "../../src/main/sync"
import { flush } from "./shims/fs"
import type { Run } from "./App"

export function Setup({ run, busy }: { run: Run; busy: boolean }) {
  const [token, setToken] = useState("")
  const [repo, setRepo] = useState("irispass-cofres")
  return (
    <form
      className="screen center m-lock"
      onSubmit={(e) => {
        e.preventDefault()
        void run(async () => {
          await connect("token", token, repo.trim())
          await syncNow()
          await flush()
        })
      }}
    >
      <img className="m-logo" src="logo.png" alt="" />
      <h1>Iris-Pass</h1>
      <p className="muted">
        Conecte ao repositório dos seus cofres. Use um token fine-grained com
        acesso só a ele, com “Contents: Read and write”.
      </p>
      <label>
        Token do GitHub
        <input
          type="password"
          autoComplete="off"
          value={token}
          onChange={(e) => setToken(e.target.value)}
        />
      </label>
      <label>
        Repositório
        <input
          autoCapitalize="none"
          value={repo}
          onChange={(e) => setRepo(e.target.value)}
        />
      </label>
      <button className="primary" disabled={busy || !token}>
        {busy ? "Conectando…" : "Conectar"}
      </button>
    </form>
  )
}
