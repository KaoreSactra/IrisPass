import './polyfill'
import { createRoot } from 'react-dom/client'
import { initFs } from './shims/fs'
import { App } from './App'
import '../../src/renderer/src/styles.css'
import '../../src/renderer/src/themes.css'
import './mobile.css'

const root = createRoot(document.getElementById('root')!)
initFs().then(
  () => root.render(<App />),
  (error: Error) => root.render(<p className="screen">Não foi possível abrir os dados do app: {error.message}</p>)
)
