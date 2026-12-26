import { strength } from '../../shared/strength'

export function Strength({ password }: { password: string }) {
  if (!password) return null
  const { level, label } = strength(password)
  return (
    <div className={`strength level-${level}`} role="status">
      <span className="bars" aria-hidden="true"><i /><i /><i /></span>
      {label}
    </div>
  )
}
