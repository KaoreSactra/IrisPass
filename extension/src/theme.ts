import { isTheme, THEMES } from '../../src/shared/themes'

/** Aplica o tema escolhido no app como variáveis CSS e acompanha as trocas. */
export function followTheme(element: HTMLElement): void {
  const apply = (value: unknown): void => {
    const theme = THEMES[isTheme(value) ? value : 'padrao']
    const vars = {
      bg: theme.bg, surface: theme.surface, raised: theme.raised, line: theme.line, text: theme.text,
      muted: theme.muted, accent: theme.accent, 'on-accent': theme.onAccent, radius: `${theme.radius}px`
    }
    for (const [name, color] of Object.entries(vars)) element.style.setProperty(`--ip-${name}`, color)
  }
  apply('padrao')
  void chrome.storage.local.get('theme').then((stored) => apply(stored.theme))
  chrome.storage.onChanged.addListener((changes, area) => { if (area === 'local' && changes.theme) apply(changes.theme.newValue) })
}
