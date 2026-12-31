// Publica o que o `npm run dist` gerou. O gh cria o release uma vez só; o electron-builder
// criava dois em paralelo e deixava arquivos para trás.
import { execFileSync } from "node:child_process"
import { existsSync, readFileSync } from "node:fs"

const { version } = JSON.parse(readFileSync("package.json", "utf8"))
const tag = `v${version}`
const installer = `dist/Iris-Pass-Setup-${version}.exe`
const files = [installer, `${installer}.blockmap`, "dist/latest.yml"]
const apk = `dist/Iris-Pass-Android-${version}.apk`
if (existsSync(apk)) files.push(apk)
const output = (command, args) =>
  execFileSync(command, args, { encoding: "utf8" }).trim()
const gh = (...args) => execFileSync("gh", args, { stdio: "inherit" })

const missing = files.filter((file) => !existsSync(file))
if (missing.length) throw new Error(`Faltam arquivos: ${missing.join(", ")}`)
if (!readFileSync("dist/latest.yml", "utf8").startsWith(`version: ${version}`))
  throw new Error(`dist/latest.yml não é da versão ${version}`)
// A tag nasce no GitHub: sem o push ela apontaria para o código antigo.
if (
  output("git", ["rev-list", "--count", "HEAD", "--not", "--remotes"]) !== "0"
)
  throw new Error("Há commits sem push. Envie antes de publicar.")

let exists = true
try {
  execFileSync("gh", ["release", "view", tag], { stdio: "ignore" })
} catch {
  exists = false
}

if (exists) gh("release", "upload", tag, ...files, "--clobber")
else
  gh(
    "release",
    "create",
    tag,
    ...files,
    "--title",
    version,
    "--generate-notes",
    "--target",
    output("git", ["rev-parse", "HEAD"]),
  )
