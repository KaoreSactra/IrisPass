// Sem argumento gera o APK de teste; com --release, o assinado que vai para o release do GitHub.
import { execSync } from "node:child_process"
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
} from "node:fs"
import { join } from "node:path"

process.chdir(import.meta.dirname)
const release = process.argv.includes("--release")
if (
  release &&
  !existsSync(
    join(
      process.env.USERPROFILE ?? process.env.HOME,
      ".irispass",
      "android-signing.properties",
    ),
  )
) {
  console.warn("Sem chave de assinatura (ver README): o release sai sem o APK.")
  process.exit(0)
}
if (release) execSync("npm run sync", { stdio: "inherit" })

const sdk =
  process.env.ANDROID_HOME ?? join(process.env.LOCALAPPDATA, "Android", "Sdk")
const roots = [
  join(process.env.ProgramFiles, "Microsoft"),
  join(process.env.USERPROFILE, ".jdks"),
]
const jdk = roots.filter(existsSync).flatMap((root) =>
  readdirSync(root)
    .filter((d) => /^jdk-21/.test(d))
    .map((d) => join(root, d)),
)[0]
if (!jdk)
  throw new Error("JDK 21 não encontrado: winget install Microsoft.OpenJDK.21")

// Caminho explícito: há máquinas em que o cmd não procura na pasta atual.
execSync(
  `${process.platform === "win32" ? ".\\gradlew.bat" : "./gradlew"} ${release ? "assembleRelease" : "assembleDebug"}`,
  {
    cwd: "android",
    stdio: "inherit",
    env: { ...process.env, JAVA_HOME: jdk, ANDROID_HOME: sdk },
  },
)
if (release) {
  const { version } = JSON.parse(readFileSync("../package.json", "utf8"))
  mkdirSync("../dist", { recursive: true })
  copyFileSync(
    "android/app/build/outputs/apk/release/app-release.apk",
    `../dist/Iris-Pass-Android-${version}.apk`,
  )
  console.log(`APK em dist/Iris-Pass-Android-${version}.apk`)
} else
  console.log("APK em mobile/android/app/build/outputs/apk/debug/app-debug.apk")
