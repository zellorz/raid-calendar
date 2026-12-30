import { useContext } from 'react'
import { pictureUrl } from '../lib/api'
import type { People } from '../lib/context'
import { isOver } from '../lib/dates'
import { SILHOUETTE, getPeople, placePeople, type Placed } from '../lib/groupPhoto'
import { guestLogsUrl } from '../lib/logs'
import { CLASSES } from '../lib/roster'
import { SheetsContext } from '../lib/sheetsContext'
import type { Raid } from '../lib/types'
import RaidScene from './RaidScene'
import { Link } from './ui'

type Props = { raid: Raid; group: People; isCard?: boolean }

/** The group in front of the raid: who is coming, or who came. In a card it is always there, and
 * it is only a picture: names and links are inside the raid. */
export default function GroupPhoto({ raid, group, isCard = false }: Props) {
  const sheets = useContext(SheetsContext)
  const over = isOver(raid.starts_at)
  const people = getPeople(raid, group, sheets.byId, over)
  if (!isCard && (!sheets.isEnabled || (over && people.length === 0))) return null

  return (
    <section
      aria-label="Foto del grupo"
      // Everything inside is measured with cqh: percentages of the height of this box
      className={`relative overflow-hidden [container-type:size] ${
        isCard ? 'aspect-9/4' : 'aspect-4/3 rounded sm:aspect-2/1 lg:aspect-5/2'
      }`}
    >
      <RaidScene instance={raid.instance} />
      {placePeople(people).map((person) => (
        <Figure
          key={person.key}
          person={person}
          isStill={isCard}
        />
      ))}
    </section>
  )
}

function Figure({ person, isStill }: { person: Placed; isStill: boolean }) {
  const { picture, characterId, name, wowClass, isMaybe, isGuest, size } = person
  const { width, height, center } = picture ?? SILHOUETTE
  const color = wowClass ? CLASSES[wowClass].color : '#a9adb4'
  const style = {
    left: `${person.x}%`,
    bottom: `${person.bottom}%`,
    // On a phone the box is narrower, and what counts is the width
    height: `min(${size}cqh, ${size * 0.58}cqw)`,
    aspectRatio: `${width} / ${height}`,
    translate: `${-center * 100}% 0`,
  }
  // The pointer only finds the body (see below): a staff can reach over the person next to it
  const className = `group pointer-events-none absolute hover:z-10 focus-visible:z-10 ${isMaybe ? 'opacity-45 hover:opacity-100 focus-visible:opacity-100' : ''}`
  // A guest has a thin light around, like someone selected in the game
  const body = (
    <span
      className="block size-full"
      style={
        isGuest
          ? { filter: `drop-shadow(0 0 0.2cqh ${color}b0) drop-shadow(0 0 0.7cqh ${color}70)` }
          : undefined
      }
    >
      {picture ? (
        <img
          src={pictureUrl(picture.id)}
          alt=""
          className="size-full drop-shadow-[0_0.5cqh_0.8cqh_rgb(0_0_0/0.55)]"
        />
      ) : (
        <Silhouette color={color} />
      )}
    </span>
  )
  if (isStill)
    return (
      <span className={className} style={style}>
        {body}
      </span>
    )
  const content = (
    <>
      <span className="block size-full transition-[filter] duration-150 group-hover:brightness-130 group-focus-visible:brightness-130">
        {body}
      </span>
      {/* The name over the head, like in the game */}
      <span
        className="absolute bottom-full mb-1 -translate-x-1/2 text-center text-lg leading-tight font-semibold whitespace-nowrap opacity-0 [text-shadow:0_0_3px_#000,0_1px_2px_#000,0_0_6px_#000] group-hover:opacity-100 group-focus-visible:opacity-100"
        style={{ left: `${center * 100}%`, color }}
      >
        {name}
        {isMaybe && <span className="block text-sm text-ink">Quizá</span>}
        {isGuest && <span className="block text-sm text-ink">Invitado</span>}
      </span>
      <span
        className="pointer-events-auto absolute inset-y-0 aspect-2/5 -translate-x-1/2"
        style={{ left: `${center * 100}%` }}
      />
    </>
  )
  if (characterId)
    return (
      <Link to={`/personajes/${characterId}`} className={className} style={style}>
        {content}
      </Link>
    )
  const url = isGuest ? guestLogsUrl(name) : null
  if (url)
    return (
      <a href={url} target="_blank" rel="noreferrer" className={className} style={style}>
        {content}
      </a>
    )
  return (
    <span className={className} style={style}>
      {content}
    </span>
  )
}

/** Someone without a picture yet: a figure in a hood, with the color of the class. */
function Silhouette({ color }: { color: string }) {
  const cloak =
    'M130 8c-40 6-56 44-52 84 4 20 8 26 2 36-40 16-52 62-56 132-4 90-10 190-20 292h252c-10-102-16-202-20-292-4-70-16-116-56-132-6-10-2-16 2-36 4-40-12-78-52-84z'
  return (
    <svg viewBox="0 0 260 560" aria-hidden="true" className="size-full">
      <path d={cloak} fill={color} />
      <path d={cloak} fill="#101114" opacity=".84" />
      <path
        d="M130 40c-24 4-32 26-30 50 2 22 16 36 30 42 14-6 28-20 30-42 2-24-6-46-30-50z"
        fill="#0b0c0e"
      />
      <path
        d="M130 150l-8 402h16zM74 210q-6 150-22 342h12q14-190 10-342zM186 210q6 150 22 342h-12q-14-190-10-342z"
        fill="#0b0c0e"
        opacity=".45"
      />
    </svg>
  )
}
