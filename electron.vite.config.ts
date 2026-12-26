import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  main: {},
  preload: {},
  renderer: {
    plugins: [react(), {
      // Só o servidor de desenvolvimento precisa de script embutido e websocket.
      name: 'csp-producao',
      apply: 'build',
      transformIndexHtml: (html) => html.replace("script-src 'self' 'unsafe-inline'; connect-src 'self' ws:", "script-src 'self'; object-src 'none'; base-uri 'none'")
    }]
  }
})
