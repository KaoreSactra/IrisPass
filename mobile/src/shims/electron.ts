import { Buffer } from 'buffer/'

export const app = { getPath: (): string => '/data' }
// A cifra acontece na gravação (shims/fs.ts), com a chave do Android Keystore.
export const safeStorage = {
  isEncryptionAvailable: (): boolean => true,
  encryptString: (text: string) => Buffer.from(text, 'utf8'),
  decryptString: (data: Uint8Array): string => Buffer.from(data).toString('utf8')
}
export const net = { fetch: (url: string, init?: RequestInit) => fetch(url, init) }
