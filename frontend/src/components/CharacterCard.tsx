import { pictureUrl } from '../lib/api'
import { CLASS_ICONS } from '../lib/classIcons'
import { CLASSES } from '../lib/roster'
import { formatItemLevel } from '../lib/sheet'
import type { Character, Picture, SheetSummary } from '../lib/types'
import CharacterFace from './CharacterFace'
import SpecIcons from './SpecIcons'
import { Link } from './ui'

type Props = {
  character: Character
  sheet: SheetSummary | undefined
  nick?: string // without it, nobody has claimed it
  isMine: boolean
}

const kindOf = (character: Character, sheet: SheetSummary | undefined) =>
  [sheet?.race, CLASSES[character.wow_class].label].filter(Boolean).join(' ')

const BOX = 1.04 // width of the place for the body, for each unit of height
const SHIFT = 0.13 // how far from the middle the body can go, in widths of the card

function placeIn({ width, height, center }: Picture) {
  const shape = width / height
  const [left, right] = [shape * center, shape * (1 - center)] // from the body to each side
  const fits = (scale: number) => {
    const shift = Math.max(0, left * scale - BOX / 2) - Math.max(0, right * scale - BOX / 2)
    return Math.abs(shift) <= SHIFT * BOX && shape * scale <= BOX ? shift : null
  }
  let scale = 1
  while (fits(scale) === null && scale > 0.6) scale -= 0.02
  const shift = fits(scale) ?? 0
  return {
    height: `${scale * 100}%`,
    left: `${50 + (shift / BOX) * 100}%`,
    translate: `${-center * 100}% 0`,
  }
}

/** Someone of the roster, whole body. */
export default function CharacterCard({ character, sheet, nick, isMine }: Props) {
  const { color } = CLASSES[character.wow_class]
  const portrait = sheet?.portrait
  return (
    <Link
      to={`/personajes/${character.id}`}
      className={`group relative isolate flex aspect-3/4 flex-col justify-end overflow-hidden rounded border transition-colors ${
        isMine ? 'border-ink' : 'border-line hover:border-edge'
      }`}
      style={{
        backgroundImage: `radial-gradient(circle at 50% 38%, color-mix(in oklab, ${color} 42%, var(--color-panel)), var(--color-panel) 72%)`,
      }}
    >
      <span className="absolute inset-x-0 top-[5%] bottom-[23%] -z-1 transition duration-200 group-hover:brightness-125">
        {portrait ? (
          <img
            src={pictureUrl(portrait.id)}
            alt=""
            loading="lazy"
            // The body in the middle, but moved as much as needed to see a long staff, and if not even
            // that is enough, smaller
            className="absolute bottom-0 max-w-none drop-shadow-[0_4px_6px_rgb(0_0_0/0.5)]"
            style={placeIn(portrait)}
          />
        ) : (
          <svg viewBox="0 0 512 512" className="absolute inset-0 m-auto size-1/2 opacity-40" aria-hidden="true">
            <path fill={color} d={CLASS_ICONS[character.wow_class]} />
          </svg>
        )}
      </span>
      {sheet?.item_level != null && (
        <span
          title="Item level"
          className="absolute top-2 right-2 rounded border border-white/15 bg-ground/85 px-2 font-display text-xl leading-7 font-semibold tabular-nums"
        >
          <span className="sr-only">Item level </span>
          {formatItemLevel(sheet.item_level)}
        </span>
      )}
      <span className="bg-linear-to-t from-ground from-55% to-transparent px-3 pt-10 pb-3 leading-tight">
        <strong className="block text-lg leading-tight font-semibold wrap-break-word" style={{ color }}>
          {character.name}
        </strong>
        <span className="mt-0.5 flex items-end justify-between gap-2">
          <span className="min-w-0">
            <span className="block">{kindOf(character, sheet)}</span>
            <span className="block truncate text-sm text-muted">{nick ?? '\u00a0'}</span>
          </span>
          {sheet && <SpecIcons specs={sheet.specs} wowClass={character.wow_class} />}
        </span>
      </span>
    </Link>
  )
}

/** Everyone else: only the face, with the level like the one of an item. */
export function SmallCharacterCard({ character, sheet, nick, isMine }: Props) {
  const level = sheet?.level ?? character.level
  return (
    <Link
      to={`/personajes/${character.id}`}
      className={`flex items-center gap-3.5 rounded border bg-panel p-2.5 leading-tight transition-colors hover:bg-raised ${
        isMine ? 'border-ink' : 'border-transparent'
      }`}
    >
      <span className="relative shrink-0">
        <CharacterFace characterId={character.id} wowClass={character.wow_class} />
        {level !== null && (
          <span
            title="Nivel"
            className="absolute -right-1.5 -bottom-1 rounded bg-ground px-1 text-xs font-semibold tabular-nums"
          >
            <span className="sr-only">Nivel </span>
            {level}
          </span>
        )}
      </span>
      <span className="min-w-0">
        <strong
          className="block font-semibold wrap-break-word"
          style={{ color: CLASSES[character.wow_class].color }}
        >
          {character.name}
        </strong>
        <span className="block text-sm">{kindOf(character, sheet)}</span>
        <span className="block truncate text-sm text-muted">{nick ?? '\u00a0'}</span>
      </span>
    </Link>
  )
}
