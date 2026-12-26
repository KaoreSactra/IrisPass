/** Cores de cada tema, usadas pelo app (barra de título) e pela extensão. */
export interface Theme {
  name: string
  hint: string
  dark: boolean
  bg: string
  surface: string
  raised: string
  line: string
  text: string
  muted: string
  accent: string
  onAccent: string
  radius: number
  titlebar: string
  symbols: string
}

export const THEMES = {
  padrao: { name: 'Padrão', hint: 'Escuro com roxo Luar Estelar', dark: true, bg: '#0e1014', surface: '#181a1f', raised: '#20232a', line: '#2c3038', text: '#e8eaf0', muted: '#9aa1af', accent: '#b79ad9', onAccent: '#100e26', radius: 10, titlebar: '#0e1014', symbols: '#c9ccd3' },
  retro: { name: 'Retrô tátil', hint: 'Papel, tinta e lima', dark: false, bg: '#e9e6df', surface: '#f4f2ec', raised: '#d6d2c8', line: '#171716', text: '#171716', muted: '#4a4944', accent: '#d9f90b', onAccent: '#171716', radius: 4, titlebar: '#171716', symbols: '#e9e6df' },
  cosmico: { name: 'Cósmico em tinta', hint: 'Preto, creme e laranja', dark: true, bg: '#08080b', surface: '#111116', raised: '#18181f', line: '#23232b', text: '#f2ede4', muted: '#a8a196', accent: '#ff6a2b', onAccent: '#140600', radius: 12, titlebar: '#08080b', symbols: '#f3e6cf' },
  ceu: { name: 'Céu pintado', hint: 'Entardecer em pinceladas', dark: true, bg: '#062a52', surface: '#0a3b6b', raised: '#1d4a76', line: '#3d5c82', text: '#fdf1e0', muted: '#c9d3e4', accent: '#ffbd6e', onAccent: '#0a2a4f', radius: 16, titlebar: '#062a52', symbols: '#fdf1e0' },
  luar: { name: 'Luar violeta', hint: 'Noite e papel com lua', dark: false, bg: '#fbf9fd', surface: '#ffffff', raised: '#e6dcf2', line: '#d9cfe8', text: '#211a3a', muted: '#5d5675', accent: '#6a45a0', onAccent: '#ffffff', radius: 14, titlebar: '#100e26', symbols: '#f5f1fb' },
  cyber: { name: 'Cyberpunk HUD', hint: 'Neon, cortes e varredura', dark: true, bg: '#0a0414', surface: '#100820', raised: '#1b1030', line: '#7a2352', text: '#e6fbff', muted: '#8fb8c4', accent: '#fcee0a', onAccent: '#050505', radius: 0, titlebar: '#0a0414', symbols: '#19e6ff' }
} satisfies Record<string, Theme>

export type ThemeId = keyof typeof THEMES
export const isTheme = (value: unknown): value is ThemeId => typeof value === 'string' && Object.hasOwn(THEMES, value)
