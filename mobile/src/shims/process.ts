// O login pelo GitHub CLI não existe no celular.
export const execFile = null
export const promisify = () => async (..._args: unknown[]): Promise<{ stdout: string }> => {
  throw new Error('No celular use um token do GitHub')
}
