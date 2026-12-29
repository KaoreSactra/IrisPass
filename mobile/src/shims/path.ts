export const join = (...parts: string[]): string => parts.join('/').replace(/\/+/g, '/')
export const dirname = (path: string): string => path.slice(0, path.lastIndexOf('/')) || '/'
export const extname = (path: string): string => /\.[^./]*$/.exec(path)?.[0] ?? ''
export function basename(path: string, ext = ''): string {
  const name = path.slice(path.lastIndexOf('/') + 1)
  return ext && name.endsWith(ext) ? name.slice(0, -ext.length) : name
}
