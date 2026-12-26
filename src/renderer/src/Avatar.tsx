import { emojiFor } from '../../shared/icons'

/** Favicon do site, ícone escolhido ou a inicial sobre uma cor estável por título. */
export function Avatar({ title, image, icon, large }: { title: string; image: string | null; icon: number; large?: boolean }) {
  const className = large ? 'avatar large' : 'avatar'
  if (image) return <span className={`${className} image`}><img src={image} alt="" /></span>
  const hue = [...title].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) % 360, 210)
  const emoji = icon ? emojiFor(icon) : undefined
  return (
    <span className={className} aria-hidden="true" style={emoji ? undefined : { background: `hsl(${hue} 45% 26%)`, color: `hsl(${hue} 80% 84%)` }}>
      {emoji ?? (title.trim()[0] ?? '?').toUpperCase()}
    </span>
  )
}
