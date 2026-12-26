import { useContext, type ReactNode } from 'react'
import { CLASS_ICONS } from '../lib/classIcons'
import { CLASSES } from '../lib/roster'
import { SheetsContext } from '../lib/sheetsContext'
import { guestLogsUrl } from '../lib/logs'
import type { WowClass } from '../lib/types'
import { Link } from './ui'

type Props = {
  name: string
  wowClass?: WowClass | null
  characterId?: number // with it, the name opens the character sheet
  hasLink?: boolean // false inside buttons
  isGuest?: boolean // the name opens Warcraft Logs
  className?: string
}

/** A character name with the icon and the color of its class. */
export default function ClassName({
  name,
  wowClass,
  characterId,
  hasLink = true,
  isGuest = false,
  className = '',
}: Props) {
  const sheets = useContext(SheetsContext)
  const url = isGuest ? guestLogsUrl(name) : null
  const outside = (content: ReactNode) =>
    url ? (
      <a
        href={url}
        target="_blank"
        rel="noreferrer"
        title={`${name} en Warcraft Logs`}
        className="-my-1 py-1 hover:underline"
      >
        {content}
      </a>
    ) : (
      content
    )
  if (!wowClass) return <span className={className}>{outside(name)}</span>
  const { label, color } = CLASSES[wowClass]
  const text = <span className="wrap-break-word">{name}</span>
  return (
    <span className={`inline-flex items-center gap-1.5 ${className}`} style={{ color }} title={label}>
      <svg viewBox="0 0 512 512" className="size-[1.15em] shrink-0" role="img" aria-label={label}>
        <path fill="currentColor" d={CLASS_ICONS[wowClass]} />
      </svg>
      {characterId && hasLink && sheets.isEnabled ? (
        <Link to={`/personajes/${characterId}`} className="py-1 hover:underline">
          {text}
        </Link>
      ) : (
        outside(text)
      )}
    </span>
  )
}
