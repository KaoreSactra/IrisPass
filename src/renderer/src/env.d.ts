import type { Api, MenuCommand } from '../../shared/types'
declare global {
  interface Window {
    api: Api
    onChanged(listener: () => void): () => void
    onMenu(listener: (command: MenuCommand, value: string) => void): () => void
  }
}
