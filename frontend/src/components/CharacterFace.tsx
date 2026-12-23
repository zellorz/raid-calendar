import { useContext } from 'react'
import { pictureUrl } from '../lib/api'
import { CLASS_ICONS } from '../lib/classIcons'
import { CLASSES } from '../lib/roster'
import { SheetsContext } from '../lib/sheetsContext'
import type { WowClass } from '../lib/types'

type Props = {
  characterId?: number // guests don't have one
  wowClass?: WowClass | null
  className?: string
}

/** The head of a character over the color of its class. Without a picture, the icon of the class.
 * Only for vertical lists: with names one after another, faces make a mess. */
export default function CharacterFace({ characterId, wowClass, className = 'size-14' }: Props) {
  const sheets = useContext(SheetsContext)
  const face = characterId ? sheets.byId.get(characterId)?.avatar_id : null
  const color = wowClass ? CLASSES[wowClass].color : '#8b8f98'
  return (
    <span
      className={`flex shrink-0 items-center justify-center overflow-hidden rounded border-2 ${className}`}
      style={{
        borderColor: color, // like the quality of an item
        backgroundColor: '#15161a',
        backgroundImage: `radial-gradient(circle at 50% 30%, ${color}a0, ${color}1a 85%)`,
      }}
    >
      {face ? (
        // The models come a bit dark
        <img src={pictureUrl(face)} alt="" loading="lazy" className="size-full brightness-135" />
      ) : wowClass ? (
        <svg viewBox="0 0 512 512" className="size-1/2" aria-hidden="true">
          <path fill={color} d={CLASS_ICONS[wowClass]} />
        </svg>
      ) : null}
    </span>
  )
}
