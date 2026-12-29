// O celular usa os mesmos arquivos de src/main do PC; aqui só se troca o que é do Windows.
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const here = (path: string): string => fileURLToPath(new URL(path, import.meta.url))

export default defineConfig({
  root: here('.'),
  plugins: [react()],
  resolve: {
    alias: {
      'node:fs': here('src/shims/fs.ts'),
      'node:path': here('src/shims/path.ts'),
      'node:crypto': here('src/shims/crypto.ts'),
      'node:child_process': here('src/shims/process.ts'),
      'node:util': here('src/shims/process.ts'),
      electron: here('src/shims/electron.ts')
    }
  },
  build: { outDir: 'dist', emptyOutDir: true, target: 'es2023' }
})
