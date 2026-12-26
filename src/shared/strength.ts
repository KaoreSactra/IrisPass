const COMMON = ['senha', 'password', 'qwerty', 'qwertyuiop', 'asdfgh', 'admin', 'welcome', 'brasil', 'irispass', 'letmein', 'iloveyou', 'abc']

/** Estimativa local e simples: não conhece todas as senhas vazadas nem palavras de dicionário. */
export function strength(password: string): { level: 1 | 2 | 3; label: string } {
  const lower = password.toLowerCase()
  const pool = (/[a-z]/.test(password) ? 26 : 0) + (/[A-Z]/.test(password) ? 26 : 0)
    + (/\d/.test(password) ? 10 : 0) + (/[^a-zA-Z\d]/.test(password) ? 33 : 0)
  // Repetições (aaaa) e sequências (1234, abcd) contam pouco.
  let length = 0
  for (let i = 0; i < lower.length; i++) {
    const step = i ? Math.abs(lower.charCodeAt(i) - lower.charCodeAt(i - 1)) : 2
    length += step <= 1 ? 0.25 : 1
  }
  let bits = length * Math.log2(pool || 1)
  if (new Set(lower).size < 5) bits /= 2
  const common = COMMON.includes(lower.replace(/[^a-z]/g, '')) && lower.length < 20
  if (common || bits < 50) return { level: 1, label: 'Senha fraca' }
  if (bits < 75) return { level: 2, label: 'Senha média' }
  return { level: 3, label: 'Senha forte' }
}
