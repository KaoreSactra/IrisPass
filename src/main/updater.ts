import { app, dialog } from "electron"
import { autoUpdater } from "electron-updater"
import { token } from "./github"
import pkg from "../../package.json"

const { owner, repo } = pkg.build.publish[0]!

autoUpdater.autoDownload = false
autoUpdater.autoInstallOnAppQuit = false

/** Repositório privado precisa do token; público funciona sem ele. */
async function check() {
  const auth = await token().catch(() => null)
  if (auth) {
    autoUpdater.setFeedURL({
      provider: "github",
      owner,
      repo,
      private: true,
      token: auth,
    })
    try {
      return await autoUpdater.checkForUpdates()
    } catch {
      // token sem acesso a este repositório: tenta como público
    }
  }
  autoUpdater.setFeedURL({ provider: "github", owner, repo })
  return autoUpdater.checkForUpdates()
}

let running = false

/** Nada é baixado nem instalado sem o usuário confirmar. */
export async function checkForUpdates(beforeQuit: () => void): Promise<string> {
  if (!app.isPackaged)
    return "A atualização automática só funciona no app instalado."
  if (running) return "Já estou verificando."
  running = true
  try {
    const result = await check()
    if (!result?.isUpdateAvailable)
      return `Você já está na versão mais recente (${app.getVersion()}).`
    const { response } = await dialog.showMessageBox({
      type: "info",
      buttons: ["Agora não", "Baixar e instalar"],
      defaultId: 1,
      cancelId: 0,
      message: `Iris-Pass ${result.updateInfo.version} disponível`,
      detail: `Você usa a versão ${app.getVersion()}. O app fecha e reabre depois de instalar.`,
    })
    if (response !== 1) return "Atualização adiada."
    await autoUpdater.downloadUpdate()
    beforeQuit()
    autoUpdater.quitAndInstall()
    return "Instalando…"
  } catch (error) {
    if (/404|No published versions/i.test((error as Error).message))
      return `Nenhuma versão publicada em ${owner}/${repo}, ou o seu login não tem acesso a ele.`
    throw new Error(
      `Não foi possível atualizar: ${(error as Error).message.split("\n")[0]}`,
    )
  } finally {
    running = false
  }
}
