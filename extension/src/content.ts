import { followTheme } from "./theme"
import {
  ask,
  type ContentMessage,
  type Credentials,
  type Match,
  type Part,
  type Pending,
} from "./messages"

const STYLE = `
:host { all: initial; }
* { box-sizing: border-box; font: 13px 'Segoe UI', system-ui, sans-serif; color: var(--ip-text); }
.box { position: fixed; background: var(--ip-surface); border: 1px solid var(--ip-line); border-radius: var(--ip-radius); padding: 6px; min-width: 240px; max-width: 320px; box-shadow: 0 8px 24px rgb(0 0 0 / .45); }
button { background: var(--ip-raised); border: 1px solid var(--ip-line); border-radius: var(--ip-radius); padding: 6px 10px; cursor: pointer; }
button:hover, button:focus-visible { border-color: var(--ip-accent); }
.item { display: block; width: 100%; text-align: left; margin-top: 4px; }
.key { position: fixed; padding: 2px 6px; background: var(--ip-accent); border: 0; color: var(--ip-on-accent); font-weight: 700; font-size: 11px; }
p { margin: 4px 6px 8px; }
small { color: var(--ip-muted); display: block; }
`

const host = document.createElement("div")
host.style.cssText = "position:fixed;z-index:2147483647;top:0;left:0"
const root = host.attachShadow({ mode: "closed" })
const style = document.createElement("style")
style.textContent = STYLE
root.append(style)
followTheme(host)

let button: HTMLButtonElement | null = null
let panel: HTMLDivElement | null = null
let bar: HTMLDivElement | null = null
let anchor: HTMLInputElement | null = null

function mount(element: HTMLElement): void {
  if (!host.isConnected) document.documentElement.append(host)
  root.append(element)
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text = "",
  className = "",
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  node.textContent = text
  node.className = className
  return node
}

/** Só reage a cliques reais do usuário, nunca a eventos criados pela página. */
function onClick(element: HTMLElement, action: () => void): void {
  element.addEventListener("mousedown", (e) => e.preventDefault())
  element.addEventListener("click", (e) => {
    if (e.isTrusted) action()
  })
}

const visible = (input: HTMLInputElement): boolean => {
  const box = input.getBoundingClientRect()
  return box.width > 0 && box.height > 0 && !input.disabled && !input.readOnly
}

const inputs = (scope: ParentNode): HTMLInputElement[] =>
  [...scope.querySelectorAll("input")].filter(visible)
const isPassword = (i: HTMLInputElement): boolean => i.type === "password"
const isUserType = (i: HTMLInputElement): boolean =>
  ["text", "email", "tel"].includes(i.type)
const hint = (i: HTMLInputElement): string =>
  `${i.autocomplete} ${i.name} ${i.id}`.toLowerCase()
const isOtp = (i: HTMLInputElement): boolean =>
  /one-time-code|totp|otp|2fa|mfa/.test(hint(i))
const isUser = (i: HTMLInputElement): boolean =>
  isUserType(i) &&
  !isOtp(i) &&
  (i.type === "email" || /user|email|login|cpf/.test(hint(i)))
const isLoginField = (i: HTMLInputElement): boolean =>
  isPassword(i) || isUser(i) || (i.type !== "password" && isOtp(i))

function usernameFor(password: HTMLInputElement): HTMLInputElement | undefined {
  const scope = inputs(password.form ?? document)
  const before = scope
    .slice(0, scope.indexOf(password))
    .filter((i) => isUserType(i) && !isOtp(i))
  return before.reverse().find(isUser) ?? before[0]
}

function write(input: HTMLInputElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  )!.set!
  input.focus()
  setter.call(input, value)
  input.dispatchEvent(new Event("input", { bubbles: true }))
  input.dispatchEvent(new Event("change", { bubbles: true }))
}

function fill(credentials: Credentials, part?: Part): void {
  if (part && part !== "both") {
    // Um dado só vai exatamente no campo clicado.
    const value = credentials[part === "user" ? "username" : part]
    if (!value) throw new Error("Esta conta não tem esse dado salvo.")
    if (anchor) write(anchor, value)
    return
  }
  const all = inputs(document)
  const password =
    (anchor && isPassword(anchor) ? anchor : undefined) ?? all.find(isPassword)
  const otp = all.find((i) => i.type !== "password" && isOtp(i))
  const clickedUser =
    part && anchor && isUserType(anchor) && !isOtp(anchor) ? anchor : undefined
  const user =
    clickedUser ?? (password ? usernameFor(password) : all.find(isUser))
  if (user && credentials.username) write(user, credentials.username)
  if (password) write(password, credentials.password)
  if (otp && credentials.totp) write(otp, credentials.totp)
}

function close(): void {
  panel?.remove()
  panel = null
}

async function open(
  input: HTMLInputElement,
  fillSingle = false,
  part?: Part,
): Promise<void> {
  close()
  anchor = input
  const box = input.getBoundingClientRect()
  const view = el("div", "", "box")
  view.style.top = `${Math.min(box.bottom + 4, innerHeight - 180)}px`
  view.style.left = `${Math.max(4, Math.min(box.left, innerWidth - 330))}px`
  const use = async (id: string): Promise<void> => {
    fill(await ask<Credentials>({ kind: "credentials", entryId: id }), part)
    close()
  }
  try {
    const matches = await ask<Match[]>({ kind: "matches" })
    if (fillSingle && matches.length === 1) return await use(matches[0]!.id)
    if (!matches.length)
      view.append(el("p", "Nenhuma conta salva para este site."))
    for (const match of matches) {
      const item = el("button", match.title || match.username, "item")
      item.append(el("small", match.username))
      onClick(item, () => void use(match.id).catch(showError))
      view.append(item)
    }
  } catch (error) {
    showError(error)
    return
  }
  panel = view
  mount(view)

  function showError(error: unknown): void {
    view.replaceChildren(el("p", (error as Error).message))
    const openApp = el("button", "Abrir Iris-Pass", "item")
    onClick(openApp, () => void ask({ kind: "focus" }).catch(() => undefined))
    if ((error as Error).message.startsWith("Desbloqueie")) view.append(openApp)
    panel = view
    mount(view)
  }
}

function showButton(input: HTMLInputElement): void {
  button?.remove()
  anchor = input
  const box = input.getBoundingClientRect()
  button = el("button", "IP", "key")
  button.title = "Preencher com Iris-Pass"
  button.style.top = `${box.top + box.height / 2 - 10}px`
  button.style.left = `${Math.min(box.right - 28, innerWidth - 30)}px`
  onClick(button, () => void open(input))
  mount(button)
}

function hide(): void {
  button?.remove()
  close()
}

document.addEventListener("focusin", (e) => {
  const target = e.target
  if (target === host) return
  if (target instanceof HTMLInputElement && isLoginField(target))
    showButton(target)
  else hide()
})
addEventListener("scroll", hide, { capture: true, passive: true })
addEventListener("resize", hide)
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") close()
})

// O menu do navegador não diz qual campo foi clicado; guarda-se o do clique direito.
let clicked: HTMLInputElement | null = null
document.addEventListener(
  "contextmenu",
  (e) => {
    const target = e.composedPath()[0]
    clicked = target instanceof HTMLInputElement ? target : null
  },
  true,
)

// ---- Oferta para salvar ----

let lastCapture = ""

function captureLogin(scope: ParentNode): void {
  // Em troca de senha há atual, nova e confirmação: a última preenchida é a nova.
  const passwords = inputs(scope).filter((i) => isPassword(i) && i.value)
  const password = passwords.at(-1)
  if (!password) return
  const username = usernameFor(passwords[0]!)?.value ?? ""
  const signature = `${username}\n${password.value}`
  if (signature === lastCapture) return
  lastCapture = signature
  void ask({ kind: "capture", username, password: password.value })
    .then(() => {
      if (window === top) setTimeout(() => void offer(), 1500)
    })
    .catch(() => undefined)
}

document.addEventListener(
  "submit",
  (e) => {
    if (e.isTrusted && e.target instanceof HTMLFormElement)
      captureLogin(e.target)
  },
  true,
)
document.addEventListener(
  "keydown",
  (e) => {
    if (
      e.isTrusted &&
      e.key === "Enter" &&
      e.target instanceof HTMLInputElement
    )
      captureLogin(e.target.form ?? document)
  },
  true,
)
document.addEventListener(
  "click",
  (e) => {
    if (!e.isTrusted || !(e.target instanceof Element)) return
    const clicked = e.target.closest("button, input[type=submit]")
    if (clicked) captureLogin(clicked.closest("form") ?? document)
  },
  true,
)

async function offer(): Promise<void> {
  const pending = await ask<Pending | null>({ kind: "pending" }).catch(
    () => null,
  )
  bar?.remove()
  if (!pending) return
  const view = el("div", "", "box")
  view.style.cssText = "top:12px;right:12px"
  const label =
    pending.status === "new" ? "Salvar a senha" : "Atualizar a senha"
  view.append(
    el(
      "p",
      `${label} de ${pending.username || "sem usuário"} em ${pending.host}?`,
    ),
  )
  const yes = el("button", pending.status === "new" ? "Salvar" : "Atualizar")
  const no = el("button", "Agora não")
  onClick(
    yes,
    () =>
      void ask({ kind: "confirmSave" }).then(
        () => view.remove(),
        (error: Error) => view.prepend(el("p", error.message)),
      ),
  )
  onClick(
    no,
    () => void ask({ kind: "dismissSave" }).finally(() => view.remove()),
  )
  view.append(yes, " ", no)
  bar = view
  mount(view)
}

if (window === top) void offer()

chrome.runtime.onMessage.addListener((message: ContentMessage, sender) => {
  if (sender.id !== chrome.runtime.id) return
  if (message.kind === "fill") {
    if (message.origin === location.origin) fill(message.credentials)
    return
  }
  if (message.kind === "menu") {
    if (clicked?.isConnected) void open(clicked, true, message.part)
    return
  }
  const active = document.activeElement
  const field =
    active instanceof HTMLInputElement && isLoginField(active)
      ? active
      : inputs(document).find(isLoginField)
  if (field) void open(field, true)
})
