// Gera uma pasta por navegador: o Firefox e o Chrome não aceitam as mesmas chaves no manifest.
import { build } from 'esbuild'
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'

const manifest = JSON.parse(readFileSync('extension/public/manifest.json', 'utf8'))
const { key, browser_specific_settings, background, ...common } = manifest
const targets = {
  chrome: { ...common, key, background: { service_worker: 'background.js' } },
  firefox: { ...common, browser_specific_settings, background: { scripts: ['background.js'] } }
}

rmSync('extension/dist', { recursive: true, force: true })
for (const [browser, content] of Object.entries(targets)) {
  const out = `extension/dist/${browser}`
  mkdirSync(out, { recursive: true })
  cpSync('extension/public', out, { recursive: true })
  writeFileSync(`${out}/manifest.json`, JSON.stringify(content, null, 2) + '\n')
  await build({
    entryPoints: ['extension/src/background.ts', 'extension/src/content.ts', 'extension/src/popup.ts'],
    outdir: out, bundle: true, format: 'iife', target: ['chrome120', 'firefox140']
  })
}
