export interface Match {
  id: string
  title: string
  username: string
  hasTotp: boolean
}
export interface Credentials {
  username: string
  password: string
  totp: string | null
}
export interface Pending {
  username: string
  host: string
  status: "new" | "update"
}
export interface Status {
  paired: boolean
  unlocked: boolean
  code: string
}

export type Message =
  | { kind: "matches" }
  | { kind: "credentials"; entryId: string }
  | { kind: "capture"; username: string; password: string }
  | { kind: "pending" }
  | { kind: "confirmSave" }
  | { kind: "dismissSave" }
  | { kind: "status" }
  | { kind: "pair" }
  | { kind: "focus" }
  | { kind: "popupMatches" }
  | { kind: "popupFill"; entryId: string }

/** O que o menu do botão direito pede para preencher. */
export type Part = "both" | "user" | "password" | "totp"

export type ContentMessage =
  | { kind: "menu"; part: Part }
  | { kind: "shortcut" }
  | { kind: "fill"; origin: string; credentials: Credentials }

export type Reply<T> = { ok: true; data: T } | { ok: false; error: string }

export const explain = (error: string): string =>
  ({
    "app-closed": "Abra o Iris-Pass.",
    "no-host": "Instale a integração nas configurações do Iris-Pass.",
    "not-paired": "Pareie a extensão pelo ícone do Iris-Pass.",
    locked: "Desbloqueie o cofre no Iris-Pass.",
  })[error] ?? error

export async function ask<T>(message: Message): Promise<T> {
  const reply = (await chrome.runtime.sendMessage(message)) as Reply<T>
  if (!reply.ok) throw new Error(explain(reply.error))
  return reply.data
}
