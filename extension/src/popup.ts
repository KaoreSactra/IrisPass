import { ask, type Match, type Status } from "./messages"
import { followTheme } from "./theme"

followTheme(document.documentElement)

const content = document.getElementById("content")!

function paragraph(text: string): HTMLParagraphElement {
  const p = document.createElement("p")
  p.textContent = text
  return p
}

function action(
  label: string,
  detail: string,
  run: () => Promise<unknown>,
): HTMLButtonElement {
  const button = document.createElement("button")
  button.textContent = label
  if (detail) {
    const small = document.createElement("small")
    small.textContent = detail
    button.append(small)
  }
  button.addEventListener("click", () => void run().catch(fail))
  return button
}

const fail = (error: unknown): void =>
  content.replaceChildren(paragraph((error as Error).message))

async function render(): Promise<void> {
  const status = await ask<Status>({ kind: "status" })
  if (!status.paired) {
    content.replaceChildren(
      paragraph(`Código de pareamento: ${status.code}`),
      action(
        "Parear com o app",
        "Confirme o mesmo código na janela do Iris-Pass",
        async () => {
          await ask({ kind: "pair" })
          await render()
        },
      ),
    )
    return
  }
  if (!status.unlocked) {
    content.replaceChildren(
      paragraph("Cofre bloqueado."),
      action("Abrir Iris-Pass", "", () => ask({ kind: "focus" })),
    )
    return
  }
  const matches = await ask<Match[]>({ kind: "popupMatches" })
  content.replaceChildren(
    ...(matches.length
      ? matches.map((m) =>
          action(m.title || m.username, m.username, async () => {
            await ask({ kind: "popupFill", entryId: m.id })
            window.close()
          }),
        )
      : [paragraph("Nenhuma conta salva para este site.")]),
  )
}

void render().catch(fail)
