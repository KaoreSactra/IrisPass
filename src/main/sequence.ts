import { escapeKeys } from './autotype'

export interface Values { username: string; password: string; url: string; title: string; notes: string; totp: string }
/** Texto = uma tecla para o SendKeys; número = pausa em milissegundos. */
export type Step = string | number

const KEYS: Record<string, string> = {
  TAB: '{TAB}', ENTER: '{ENTER}', SPACE: ' ', BACKSPACE: '{BACKSPACE}', DELETE: '{DELETE}', ESC: '{ESC}',
  UP: '{UP}', DOWN: '{DOWN}', LEFT: '{LEFT}', RIGHT: '{RIGHT}', HOME: '{HOME}', END: '{END}'
}

export const DEFAULT_SEQUENCE = '{USERNAME}{TAB}{PASSWORD}{ENTER}'

/** Sintaxe do KeePassXC: {USERNAME}, {TAB}, {TAB 3}, {DELAY 500}, {DELAY=50}. */
export function compile(sequence: string, values: Values, delay: number): { steps: Step[]; delay: number } {
  const steps: Step[] = []
  let perKey = delay
  const type = (value: string): void => {
    for (const char of value) if (!'\r\n\t'.includes(char)) steps.push(escapeKeys(char))
  }
  for (const match of sequence.matchAll(/\{\{\}|\{\}\}|\{([^{}]*)\}|([\s\S])/g)) {
    const [whole, token, literal] = match
    if (literal !== undefined) type(literal)
    else if (token === undefined) steps.push(whole)
    else {
      const name = token.toUpperCase()
      const pause = /^DELAY (\d+)$/.exec(name)
      const speed = /^DELAY=(\d+)$/.exec(name)
      const repeated = /^([A-Z]+)(?: (\d+))?$/.exec(name)
      const field = name.toLowerCase()
      if (pause) steps.push(Math.min(10000, Number(pause[1])))
      else if (speed) perKey = Math.min(1000, Number(speed[1]))
      else if (Object.hasOwn(values, field)) type(values[field as keyof Values])
      else if (repeated && Object.hasOwn(KEYS, repeated[1]!)) {
        for (let i = 0; i < Math.min(50, Number(repeated[2] ?? 1)); i++) steps.push(KEYS[repeated[1]!]!)
      } else throw new Error(`Comando de digitação desconhecido: {${token}}`)
    }
  }
  if (!steps.length) throw new Error('Não há o que digitar')
  if (steps.length > 5000) throw new Error('Sequência longa demais')
  return { steps, delay: perKey }
}
