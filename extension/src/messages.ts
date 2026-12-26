export interface Match { id: string; title: string; username: string; hasTotp: boolean }
export interface Credentials { username: string; password: string; totp: string | null }
export interface Pending { username: string; host: string; status: 'new' | 'update' }
export interface Status { paired: boolean; unlocked: boolean; code: string }

export type Message =
  | { kind: 'matches' }
  | { kind: 'credentials'; entryId: string }
  | { kind: 'capture'; username: string; password: string }
  | { kind: 'pending' }
  | { kind: 'confirmSave' }
  | { kind: 'dismissSave' }
  | { kind: 'status' }
  | { kind: 'pair' }
  | { kind: 'focus' }
  | { kind: 'popupMatches' }
  | { kind: 'popupFill'; entryId: string }

export type ContentMessage =
  | { kind: 'shortcut' }
  | { kind: 'fill'; origin: string; credentials: Credentials }

export type Reply<T> = { ok: true; data: T } | { ok: false; error: string }

export const explain = (error: string): string =>
  ({
    'app-closed': 'Abra o IrisPass.',
    'no-host': 'Instale a integração nas configurações do IrisPass.',
    'not-paired': 'Pareie a extensão pelo ícone do IrisPass.',
    locked: 'Desbloqueie o cofre no IrisPass.'
  })[error] ?? error

export async function ask<T>(message: Message): Promise<T> {
  const reply = (await chrome.runtime.sendMessage(message)) as Reply<T>
  if (!reply.ok) throw new Error(explain(reply.error))
  return reply.data
}
