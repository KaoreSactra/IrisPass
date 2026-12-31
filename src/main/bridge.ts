import { app, dialog, BrowserWindow } from "electron"
import { createServer, type Socket } from "node:net"
import { createHash, randomBytes } from "node:crypto"
import { execFile } from "node:child_process"
import { copyFileSync, existsSync } from "node:fs"
import { join } from "node:path"
import { promisify } from "node:util"

import { totp } from "./totp"
import {
  commit,
  currentDb,
  dbOf,
  entryData,
  entryInfo,
  entryUrls,
  exclusive,
  findEntry,
  openVaults,
  unlockedName,
  walk,
  writeEntry,
} from "./vault"
import type { kdbxweb } from "./kdbx"
import { config, persist, writeAtomic } from "./store"
import { syncNow } from "./sync"
import { matchUrl } from "../shared/url"
import type { EntryInfo } from "../shared/types"

const HOST = "com.irispass.host"
const FIREFOX_ID = "irispass@local"
export const CHROME_ID = "fdhhckhdicfboldcdkbnhjnenfdkigih"
/** Nome aleatório: outro usuário do PC não consegue criar o canal antes e se passar pelo app. */
function pipeName(): string {
  if (!config().pipe) {
    config().pipe = randomBytes(24).toString("hex")
    persist()
  }
  return `\\\\.\\pipe\\irispass-${config().pipe}`
}

const nativeDir = (): string => join(app.getPath("userData"), "native")

/** Reescreve a integração já instalada: o caminho do app muda ao instalar ou atualizar. */
export async function refreshBridge(): Promise<void> {
  if (app.isPackaged && existsSync(join(nativeDir(), "host.js")))
    await installBridge()
}

interface Request {
  id: string
  type: string
  token?: string
  url?: string
  entryId?: string
  username?: string
  password?: string
}

const hash = (value: string): string =>
  createHash("sha256").update(value).digest("hex")
let pairing = false

/** O id enviado à extensão é "cofre/entrada"; nomes de cofre não têm barra. */
function matches(url: string): EntryInfo[] {
  const found: EntryInfo[] = []
  const vaults = openVaults()
  for (const [name, db] of vaults)
    walk(db, (group, _d, recycled) => {
      if (recycled) return
      for (const e of group.entries) {
        if (!entryUrls(e).some((u) => matchUrl(u, url))) continue
        const info = entryInfo(e, false, db)
        found.push({
          ...info,
          id: `${name}/${info.id}`,
          title: vaults.length > 1 ? `${info.title} · ${name}` : info.title,
        })
      }
    })
  return found
}

function locate(id: string): {
  name: string
  db: kdbxweb.Kdbx
  entryId: string
} {
  const slash = id.indexOf("/")
  const name = id.slice(0, slash)
  const db = dbOf(name)
  if (!db) throw new Error("locked")
  return { name, db, entryId: id.slice(slash + 1) }
}

function target(url: string, username: string): EntryInfo | undefined {
  const all = matches(url)
  return (
    all.find((e) => e.username === username) ??
    (!username && all.length === 1 ? all[0] : undefined)
  )
}

async function pair(token: string): Promise<boolean> {
  if (pairing) return false
  pairing = true
  try {
    const code = hash(token).slice(0, 6).toUpperCase()
    const window = BrowserWindow.getAllWindows()[0]
    window?.show()
    window?.focus()
    const { response } = await dialog.showMessageBox(window!, {
      type: "question",
      title: "Parear extensão",
      buttons: ["Recusar", "Permitir"],
      defaultId: 0,
      cancelId: 0,
      message: "Uma extensão de navegador quer acessar o Iris-Pass.",
      detail: `Permita só se você acabou de pedir o pareamento e o código na extensão for ${code}.`,
    })
    if (response !== 1) return false
    config().paired.push(hash(token))
    persist()
    return true
  } finally {
    pairing = false
  }
}

async function handle(request: Request): Promise<unknown> {
  const token = typeof request.token === "string" ? request.token : ""
  const paired = config().paired.includes(hash(token))
  if (request.type === "status")
    return { paired, unlocked: unlockedName() !== null }
  if (request.type === "pair") {
    if (token.length < 32) throw new Error("Token inválido")
    return { paired: paired || (await pair(token)) }
  }
  if (!paired) throw new Error("not-paired")
  if (request.type === "focus") {
    BrowserWindow.getAllWindows()[0]?.show()
    BrowserWindow.getAllWindows()[0]?.focus()
    return {}
  }
  if (!currentDb()) throw new Error("locked")
  const url = String(request.url ?? "")
  if (request.type === "matches") return { entries: matches(url) }
  if (request.type === "credentials") {
    const { db, entryId } = locate(String(request.entryId))
    const { recycled } = findEntry(db, entryId)
    const data = entryData(entryId, db)
    if (recycled || ![data.url, ...data.urls].some((u) => matchUrl(u, url)))
      throw new Error("Entrada não pertence a este site")
    return {
      username: data.username,
      password: data.password,
      totp: totp(data.otp)?.code ?? null,
    }
  }
  const username = String(request.username ?? "")
  const password = String(request.password ?? "")
  if (!password) throw new Error("Senha vazia")
  if (request.type === "check") {
    const existing = target(url, username)
    if (!existing) return { status: "new" }
    const found = locate(existing.id)
    return {
      status:
        entryData(found.entryId, found.db).password === password
          ? "same"
          : "update",
    }
  }
  if (request.type === "save") {
    await exclusive(async () => {
      const existing = target(url, username)
      // Senha nova vai para o cofre que está na tela; atualização, para o cofre onde a conta está.
      const found = existing ? locate(existing.id) : null
      const name = found?.name ?? unlockedName()
      const db = name ? dbOf(name) : undefined
      if (!name || !db) throw new Error("locked")
      const page = new URL(url)
      writeEntry(
        db,
        found
          ? { ...entryData(found.entryId, db), password }
          : {
              id: null,
              groupId: db.getDefaultGroup().uuid.id,
              title: page.hostname,
              username,
              password,
              url: page.origin,
              notes: "",
              otp: "",
              recovery: "",
              attachments: [],
              tags: [],
              expires: null,
              urls: [],
              attributes: [],
              iconId: null,
              color: "",
              sequence: "",
              autotype: true,
              windows: [],
            },
      )
      await commit(name)
    })
    BrowserWindow.getAllWindows()[0]?.webContents.send("changed")
    void syncNow()
    return {}
  }
  throw new Error("Pedido desconhecido")
}

function serve(socket: Socket): void {
  let buffer = ""
  socket.setEncoding("utf8")
  socket.on("error", () => socket.destroy())
  socket.on("data", (chunk: string) => {
    buffer += chunk
    if (buffer.length > 1_000_000) return void socket.destroy()
    let end: number
    while ((end = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, end)
      buffer = buffer.slice(end + 1)
      let request: Request
      try {
        request = JSON.parse(line) as Request
      } catch {
        continue
      }
      handle(request)
        .then(
          (data) => ({ id: request.id, ok: true, data }),
          (error: Error) => ({
            id: request.id,
            ok: false,
            error: error.message,
          }),
        )
        .then((reply) => {
          if (!socket.destroyed)
            socket.write(
              `${JSON.stringify({ ...reply, theme: config().theme })}\n`,
            )
        })
    }
  })
}

export function startBridge(): void {
  const server = createServer(serve)
  server.on("error", (error) =>
    console.error("Ponte com a extensão indisponível:", error.message),
  )
  server.listen(pipeName())
}

/** Registra o host de mensagens nativas no Firefox, Chrome e Edge do usuário atual. */
export async function installBridge(): Promise<string> {
  const dir = nativeDir()
  const script = join(dir, "host.js")
  const source = app.isPackaged
    ? join(process.resourcesPath, "host.js")
    : join(app.getAppPath(), "resources", "host.js")
  writeAtomic(script, "")
  copyFileSync(source, script)
  writeAtomic(join(dir, "pipe.txt"), pipeName())
  const launcher = join(dir, "host.bat")
  // O cmd lê o .bat na codepage OEM; sem o chcp, caminho com acento (nome de usuário) quebra.
  writeAtomic(
    launcher,
    `@echo off\r\nchcp 65001 >nul\r\nset ELECTRON_RUN_AS_NODE=1\r\n"${process.execPath}" "${script}" %*\r\n`,
  )
  const base = {
    name: HOST,
    description: "Iris-Pass",
    path: launcher,
    type: "stdio",
  }
  const chrome = join(dir, "chrome.json")
  const firefox = join(dir, "firefox.json")
  writeAtomic(
    chrome,
    JSON.stringify(
      { ...base, allowed_origins: [`chrome-extension://${CHROME_ID}/`] },
      null,
      2,
    ),
  )
  writeAtomic(
    firefox,
    JSON.stringify({ ...base, allowed_extensions: [FIREFOX_ID] }, null, 2),
  )
  const keys: [string, string][] = [
    ["Mozilla", firefox],
    ["Google\\Chrome", chrome],
    ["Microsoft\\Edge", chrome],
  ]
  for (const [browser, manifest] of keys) {
    await promisify(execFile)(
      "reg",
      [
        "add",
        `HKCU\\Software\\${browser}\\NativeMessagingHosts\\${HOST}`,
        "/ve",
        "/t",
        "REG_SZ",
        "/d",
        manifest,
        "/f",
      ],
      { windowsHide: true },
    )
  }
  return "Integração registrada no Firefox, Chrome e Edge"
}
