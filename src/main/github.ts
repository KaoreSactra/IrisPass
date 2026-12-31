import { safeStorage } from "electron"
import { execFile } from "node:child_process"
import { promisify } from "node:util"
import { config, persist } from "./store"

const run = promisify(execFile)

export class GitHubError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
  }
}

export async function token(): Promise<string> {
  if (config().authMode === "gh") {
    try {
      const { stdout } = await run("gh", ["auth", "token"], {
        windowsHide: true,
      })
      return stdout.trim()
    } catch {
      throw new Error(
        'GitHub CLI sem login. Rode "gh auth login" ou use um token.',
      )
    }
  }
  const stored = config().token
  if (!stored) throw new Error("Nenhum token salvo")
  return safeStorage.decryptString(Buffer.from(stored, "base64"))
}

async function request<T>(
  path: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  const response = await fetch(`https://api.github.com${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${await token()}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "Iris-Pass",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(30000),
  })
  if (!response.ok) {
    const detail =
      ((await response.json().catch(() => ({}))) as { message?: string })
        .message ?? response.statusText
    throw new GitHubError(`GitHub: ${detail}`, response.status)
  }
  return (await response.json()) as T
}

interface Repo {
  full_name: string
  private: boolean
}

export async function assertPrivate(repo: string): Promise<void> {
  if (!(await request<Repo>(`/repos/${repo}`)).private)
    throw new Error(
      `O repositório ${repo} não é privado. Sincronização interrompida.`,
    )
}

export async function connect(
  mode: "gh" | "token",
  secret: string,
  repoName: string,
): Promise<void> {
  if (!/^[A-Za-z0-9._-]{1,100}$/.test(repoName))
    throw new Error("Nome de repositório inválido")
  const cfg = config()
  const previous = { authMode: cfg.authMode, token: cfg.token }
  try {
    cfg.authMode = mode
    if (mode === "token") {
      if (!secret.trim()) throw new Error("Cole o token")
      if (!safeStorage.isEncryptionAvailable())
        throw new Error("Criptografia do Windows indisponível")
      cfg.token = safeStorage.encryptString(secret.trim()).toString("base64")
    } else cfg.token = null
    const { login } = await request<{ login: string }>("/user")
    const full = `${login}/${repoName}`
    try {
      await assertPrivate(full)
    } catch (error) {
      if (!(error instanceof GitHubError && error.status === 404)) throw error
      await request("/user/repos", "POST", {
        name: repoName,
        private: true,
        auto_init: true,
        description: "Cofres do Iris-Pass (criptografados)",
      })
    }
    // Outro repositório: o estado de sincronização anterior não vale mais.
    if (cfg.repo !== full)
      Object.values(cfg.vaults).forEach((v) => {
        v.sha = null
        v.dirty = true
      })
    cfg.repo = full
    persist()
  } catch (error) {
    Object.assign(cfg, previous)
    throw error
  }
}

/** O mesmo sha que o git dá a um arquivo, para comparar sem baixar. */
export async function blobSha(data: Buffer): Promise<string> {
  // Web Crypto existe no Node e no WebView do Android.
  const hash = await crypto.subtle.digest(
    "SHA-1",
    new Uint8Array(Buffer.concat([Buffer.from(`blob ${data.length}\0`), data])),
  )
  return Buffer.from(hash).toString("hex")
}

/** Nome do cofre -> sha do blob no GitHub. */
export async function listVaultFiles(
  repo: string,
): Promise<Map<string, string>> {
  const items = await request<{ name: string; sha: string; type: string }[]>(
    `/repos/${repo}/contents/`,
  )
  return new Map(
    items
      .filter((i) => i.type === "file" && i.name.endsWith(".kdbx"))
      .map((i) => [i.name.slice(0, -5), i.sha]),
  )
}

export async function download(repo: string, sha: string): Promise<Buffer> {
  const blob = await request<{ content: string }>(
    `/repos/${repo}/git/blobs/${sha}`,
  )
  return Buffer.from(blob.content, "base64")
}

export async function remove(
  repo: string,
  name: string,
  sha: string,
): Promise<void> {
  await request(
    `/repos/${repo}/contents/${encodeURIComponent(`${name}.kdbx`)}`,
    "DELETE",
    { message: `Remove ${name}`, sha },
  )
}

export async function upload(
  repo: string,
  name: string,
  data: Buffer,
  sha: string | null,
): Promise<string> {
  const result = await request<{ content: { sha: string } }>(
    `/repos/${repo}/contents/${encodeURIComponent(`${name}.kdbx`)}`,
    "PUT",
    {
      message: `Atualiza ${name}`,
      content: data.toString("base64"),
      ...(sha ? { sha } : {}),
    },
  )
  return result.content.sha
}
