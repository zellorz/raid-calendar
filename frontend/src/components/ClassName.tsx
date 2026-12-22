import { CLASS_ICONS } from '../lib/classIcons'
import { CLASSES } from '../lib/roster'
import type { WowClass } from '../lib/types'

type Props = { name: string; wowClass?: WowClass | null; className?: string }

/** A character name with the icon and the color of its class. */
export default function ClassName({ name, wowClass, className = '' }: Props) {
  if (!wowClass) return <span className={className}>{name}</span>
  const { label, color } = CLASSES[wowClass]
  return (
    <span className={`inline-flex items-baseline gap-1.5 ${className}`} style={{ color }} title={label}>
      <svg viewBox="0 0 512 512" className="size-[1.15em] shrink-0 self-center" role="img" aria-label={label}>
        <path fill="currentColor" d={CLASS_ICONS[wowClass]} />
      </svg>
      <span className="wrap-break-word">{name}</span>
    </span>
  )
}
