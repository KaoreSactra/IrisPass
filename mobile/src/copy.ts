import { config } from '../../src/main/store'
import { Secure } from './native'

export async function copy(label: string, text: string, notify: (message: string) => void): Promise<void> {
  const seconds = config().clipboardSeconds
  await Secure.copy({ text, seconds })
  notify(`${label} copiado · limpa em ${seconds}s`)
}
