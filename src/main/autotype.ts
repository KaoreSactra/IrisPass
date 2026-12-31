import { spawn } from "node:child_process"
import type { Step } from "./sequence"

/** Caracteres que o SendKeys trata como comando precisam ir entre chaves. */
export const escapeKeys = (text: string): string =>
  text.replace(/[+^%~(){}[\]]/g, "{$&}")

// Os dados chegam pela entrada padrão; nada secreto vai na linha de comando.
const SCRIPT = `
$ErrorActionPreference = 'Stop'
$req = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::In.ReadToEnd())) | ConvertFrom-Json
if ($req.mode -eq 'copy') {
  Add-Type -AssemblyName System.Windows.Forms
  $data = New-Object System.Windows.Forms.DataObject
  $data.SetData([System.Windows.Forms.DataFormats]::UnicodeText, [string]$req.text)
  # Marcas do Windows: não guardar no histórico (Win+V) nem enviar à área de transferência na nuvem.
  foreach ($format in 'ExcludeClipboardContentFromMonitorProcessing', 'CanIncludeInClipboardHistory', 'CanUploadToCloudClipboard') {
    $data.SetData($format, (New-Object System.IO.MemoryStream(,[byte[]](0, 0, 0, 0))))
  }
  [System.Windows.Forms.Clipboard]::SetDataObject($data, $true)
  exit 0
}
Add-Type -Namespace Iris-Pass -Name Win -MemberDefinition '
[DllImport("user32.dll")] public static extern System.IntPtr GetForegroundWindow();
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(System.IntPtr h);
[DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(System.IntPtr h, System.Text.StringBuilder s, int n);
[DllImport("user32.dll")] public static extern short GetAsyncKeyState(int k);'
if ($req.mode -eq 'window') {
  $h = [Iris-Pass.Win]::GetForegroundWindow()
  $title = New-Object System.Text.StringBuilder 512
  [void][Iris-Pass.Win]::GetWindowText($h, $title, 512)
  Write-Output ("{0}|{1}" -f $h.ToInt64(), [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($title.ToString())))
  exit 0
}
Add-Type -AssemblyName System.Windows.Forms
# Espera soltar Ctrl, Alt, Shift e Windows do atalho antes de digitar.
for ($i = 0; $i -lt 100; $i++) {
  if (-not (@(0x10, 0x11, 0x12, 0x5B) | Where-Object { [Iris-Pass.Win]::GetAsyncKeyState($_) -band 0x8000 })) { break }
  Start-Sleep -Milliseconds 30
}
$target = [IntPtr][int64]$req.hwnd
[void][Iris-Pass.Win]::SetForegroundWindow($target)
Start-Sleep -Milliseconds 200
foreach ($step in $req.steps) {
  if ($step -is [string]) {
    # Se o foco sair da janela escolhida, para na hora.
    if ([Iris-Pass.Win]::GetForegroundWindow() -ne $target) { exit 2 }
    [System.Windows.Forms.SendKeys]::SendWait($step)
    if ($req.delay -gt 0) { Start-Sleep -Milliseconds $req.delay }
  } else { Start-Sleep -Milliseconds $step }
}
`

function run(request: object): Promise<string> {
  return new Promise((resolve, reject) => {
    const encoded = Buffer.from(SCRIPT, "utf16le").toString("base64")
    const child = spawn(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-EncodedCommand", encoded],
      { windowsHide: true },
    )
    let output = ""
    child.stdout.on("data", (chunk) => {
      output += String(chunk)
    })
    child.on("error", reject)
    child.on("exit", (code) => {
      if (code === 0) resolve(output.trim())
      else
        reject(
          new Error(
            code === 2
              ? "A janela de destino perdeu o foco; a digitação parou"
              : "Não foi possível digitar na janela",
          ),
        )
    })
    child.stdin.end(
      Buffer.from(JSON.stringify(request), "utf8").toString("base64"),
    )
  })
}

export async function copySecret(text: string): Promise<void> {
  await run({ mode: "copy", text })
}

export interface Target {
  hwnd: string
  title: string
}

export async function foregroundWindow(): Promise<Target> {
  const [hwnd = "0", title = ""] = (await run({ mode: "window" })).split("|")
  return { hwnd, title: Buffer.from(title, "base64").toString("utf8") }
}

export async function send(
  hwnd: string,
  steps: Step[],
  delay: number,
): Promise<void> {
  await run({ mode: "send", hwnd, steps, delay })
}
