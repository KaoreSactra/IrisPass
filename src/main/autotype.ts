import { spawn } from 'node:child_process'

/** Caracteres que o SendKeys trata como comando precisam ir entre chaves. */
export const escapeKeys = (text: string): string => text.replace(/[\r\n\t]/g, '').replace(/[+^%~(){}[\]]/g, '{$&}')

const SCRIPT = `
$keys = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::In.ReadToEnd()))
Add-Type -AssemblyName System.Windows.Forms
[System.Windows.Forms.SendKeys]::SendWait($keys)
`

/** Digita na janela em foco. O texto vai pela entrada padrão, nunca na linha de comando. */
export function sendKeys(keys: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', SCRIPT], { windowsHide: true })
    child.on('error', reject)
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error('Não foi possível digitar na janela'))))
    child.stdin.end(Buffer.from(keys, 'utf8').toString('base64'))
  })
}
