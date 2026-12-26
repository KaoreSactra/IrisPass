/** Ícones padrão do formato KeePass, pelo número que vai gravado no .kdbx. */
export const ICONS: readonly (readonly [number, string, string])[] = [
  [0, '🔑', 'Chave (padrão)'], [1, '🌐', 'Site'], [2, '⚠️', 'Atenção'], [3, '🗄️', 'Servidor'], [7, '📝', 'Nota'],
  [9, '🪪', 'Identidade'], [11, '📷', 'Câmera'], [19, '✉️', 'E-mail'], [20, '⚙️', 'Configuração'], [23, '🖥️', 'Computador'],
  [27, '💾', 'Disco'], [30, '⌨️', 'Terminal'], [36, '📦', 'Arquivo'], [37, '🏦', 'Banco'], [48, '📁', 'Pasta']
]
export const emojiFor = (icon: number): string | undefined => ICONS.find(([id]) => id === icon)?.[1]
