import { registerPlugin } from '@capacitor/core'

/** Parte nativa (android-src/SecurePlugin.java): chave no Android Keystore e área de transferência. */
export const Secure = registerPlugin<{
  encrypt(options: { data: string }): Promise<{ data: string }>
  decrypt(options: { data: string }): Promise<{ data: string }>
  copy(options: { text: string; seconds: number }): Promise<void>
  install(options: { url: string; token: string }): Promise<void>
}>('Secure')
