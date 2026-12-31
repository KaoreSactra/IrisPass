import { dialog, globalShortcut, type BrowserWindow } from "electron"
import { foregroundWindow, send, type Target } from "./autotype"
import { compile, DEFAULT_SEQUENCE } from "./sequence"
import { text } from "./kdbx"
import { totp } from "./totp"
import { config } from "./store"
import { entryData, findEntry, openVaults, walk } from "./vault"
import { matchesWindow } from "../shared/match"
import type { EntryData, PickerItem } from "../shared/types"

interface Host {
  window: () => BrowserWindow | null
  show: () => void
  picker: (title: string, items: PickerItem[]) => void
}

let host: Host
let pending: { target: Target; hidden: boolean } | null = null
let busy = false
/** Verdadeiro enquanto o próprio app se minimiza para digitar (não deve bloquear o cofre). */
export let typing = false

export const setupTyping = (value: Host): void => {
  host = value
}

const wait = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms))
const ownWindow = (target: Target): boolean => {
  const window = host.window()
  return (
    !!window &&
    String(window.getNativeWindowHandle().readUInt32LE(0)) === target.hwnd
  )
}

function prepare(data: EntryData, sequence: string) {
  const values = {
    username: data.username,
    password: data.password,
    url: data.url,
    title: data.title,
    notes: data.notes,
    totp: totp(data.otp)?.code ?? "",
  }
  return compile(sequence, values, config().typingDelay)
}

async function minimized<T>(hide: boolean, task: () => Promise<T>): Promise<T> {
  typing = true
  try {
    if (hide) host.window()?.hide()
    else host.window()?.minimize()
    await wait(500)
    return await task()
  } finally {
    typing = false
  }
}

/** Pelo menu da entrada: digita na janela que estava atrás do Iris-Pass. */
export async function typeFromApp(
  data: EntryData,
  sequence: string,
): Promise<void> {
  const { steps, delay } = prepare(data, sequence)
  await minimized(false, async () => {
    const target = await foregroundWindow()
    if (ownWindow(target) || target.hwnd === "0")
      throw new Error("Deixe a janela de destino logo atrás do Iris-Pass")
    await send(target.hwnd, steps, delay)
  })
}

function candidates(title: string): PickerItem[] {
  const items: PickerItem[] = []
  for (const [vault, db] of openVaults())
    walk(db, (group, _depth, recycled) => {
      if (recycled) return
      for (const entry of group.entries) {
        if (entry.autoType.enabled === false) continue
        items.push({
          id: `${vault}/${entry.uuid.id}`,
          vault,
          title: text(entry, "Title"),
          username: text(entry, "UserName"),
          matched: matchesWindow(
            title,
            text(entry, "Title"),
            text(entry, "URL"),
            entry.autoType.items.map((i) => i.window),
          ),
        })
      }
    })
  return items.sort(
    (a, b) =>
      Number(b.matched) - Number(a.matched) ||
      a.title.localeCompare(b.title, "pt-BR"),
  )
}

async function typeEntry(id: string, target: Target): Promise<void> {
  const [vault, uuid] = [
    id.slice(0, id.indexOf("/")),
    id.slice(id.indexOf("/") + 1),
  ]
  const db = openVaults().find(([name]) => name === vault)?.[1]
  if (!db) throw new Error("Cofre bloqueado")
  const { entry } = findEntry(db, uuid)
  const association = entry.autoType.items.find((i) =>
    matchesWindow(target.title, "", "", [i.window]),
  )
  const sequence =
    association?.keystrokeSequence ||
    entry.autoType.defaultSequence ||
    DEFAULT_SEQUENCE
  const { steps, delay } = prepare(entryData(uuid, db), sequence)
  await send(target.hwnd, steps, delay)
}

const report = (error: Error): void => {
  void dialog.showMessageBox({ type: "warning", message: error.message })
}

async function onShortcut(): Promise<void> {
  if (busy) return
  busy = true
  try {
    const target = await foregroundWindow()
    if (ownWindow(target) || target.hwnd === "0") return
    if (!openVaults().length) {
      host.show()
      throw new Error("Desbloqueie um cofre e use o atalho de novo.")
    }
    const items = candidates(target.title)
    const matched = items.filter((i) => i.matched)
    if (!config().autotypeConfirm && matched.length === 1)
      return await typeEntry(matched[0]!.id, target)
    pending = { target, hidden: !host.window()?.isVisible() }
    host.show()
    host.picker(target.title, items)
  } catch (error) {
    report(error as Error)
  } finally {
    busy = false
  }
}

export async function pick(id: string | null): Promise<void> {
  const current = pending
  pending = null
  if (!current) return
  if (!id) {
    if (current.hidden) host.window()?.hide()
    return
  }
  try {
    await minimized(current.hidden, () => typeEntry(id, current.target))
  } catch (error) {
    report(error as Error)
  }
}

/** Registra o atalho global; devolve falso se outro programa já o usa ou se o texto é inválido. */
export function registerShortcut(accelerator: string): boolean {
  globalShortcut.unregisterAll()
  if (!accelerator) return true
  try {
    return globalShortcut.register(accelerator, () => void onShortcut())
  } catch {
    return false
  }
}
