import { useContext } from 'react'
import { pictureUrl } from '../lib/api'
import { CLASS_ICONS } from '../lib/classIcons'
import { CLASSES } from '../lib/roster'
import { SheetsContext } from '../lib/sheetsContext'
import type { WowClass } from '../lib/types'
import { Link } from './ui'

type Props = {
  name: string
  wowClass?: WowClass | null
  characterId?: number // with it, the name shows the face and opens the character sheet
  hasLink?: boolean // false inside buttons
  hasFace?: boolean
  className?: string
}

/** A character name with the icon and the color of its class. */
export default function ClassName({
  name,
  wowClass,
  characterId,
  hasLink = true,
  hasFace = true,
  className = '',
}: Props) {
  const sheets = useContext(SheetsContext)
  if (!wowClass) return <span className={className}>{name}</span>
  const { label, color } = CLASSES[wowClass]
  const face = hasFace && characterId ? sheets.byId.get(characterId)?.avatar_id : null
  const text = <span className="wrap-break-word">{name}</span>
  return (
    <span className={`inline-flex items-center gap-1.5 ${className}`} style={{ color }} title={label}>
      {face && (
        <img
          src={pictureUrl(face)}
          alt=""
          loading="lazy"
          className="size-[1.75em] shrink-0 rounded-sm"
        />
      )}
      <svg viewBox="0 0 512 512" className="size-[1.15em] shrink-0" role="img" aria-label={label}>
        <path fill="currentColor" d={CLASS_ICONS[wowClass]} />
      </svg>
      {characterId && hasLink && sheets.isEnabled ? (
        <Link to={`/personajes/${characterId}`} className="py-1 hover:underline">
          {text}
        </Link>
      ) : (
        text
      )}
    </span>
  )
}
