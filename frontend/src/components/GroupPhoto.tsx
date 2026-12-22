import { useContext } from 'react'
import { pictureUrl } from '../lib/api'
import { isOver } from '../lib/dates'
import { getPeople, placePeople, type Placed } from '../lib/groupPhoto'
import { CLASSES } from '../lib/roster'
import { SheetsContext } from '../lib/sheetsContext'
import type { Player, Raid } from '../lib/types'
import RaidScene from './RaidScene'
import { Link } from './ui'

/** The group in front of the raid: who is coming, or who came. */
export default function GroupPhoto({ raid, players }: { raid: Raid; players: Player[] }) {
  const sheets = useContext(SheetsContext)
  const over = isOver(raid.starts_at)
  const people = getPeople(raid, players, sheets.byId, over)
  if (!sheets.isEnabled || (over && people.length === 0)) return null

  return (
    <section
      aria-label="Foto del grupo"
      // Everything inside is measured with cqh: percentages of the height of this box
      className="relative aspect-4/3 overflow-hidden rounded [container-type:size] sm:aspect-2/1 lg:aspect-5/2"
    >
      <RaidScene instance={raid.instance} />
      {people.length === 0 && (
        <p className="absolute inset-x-0 bottom-[12%] px-6 text-center text-lg font-semibold">
          Aquí irá la foto del grupo. Apúntate y sales.
        </p>
      )}
      {placePeople(people).map((person) => (
        <Figure key={person.key} person={person} />
      ))}
    </section>
  )
}

function Figure({ person }: { person: Placed }) {
  const { picture, characterId, name, scale } = person
  const { width, height, center } = picture ?? SILHOUETTE
  const style = {
    left: `${person.x}%`,
    bottom: `${person.bottom}%`,
    height: `${Math.min(height * scale, 92 - person.bottom)}cqh`,
    aspectRatio: `${width} / ${height}`,
    translate: `${-center * 100}% 0`,
  }
  const className = `absolute transition-[filter] duration-150 hover:brightness-130 ${person.isMaybe ? 'opacity-45' : ''}`
  const label = person.isMaybe ? `${name} (quizá)` : name
  const content = picture ? (
    <img
      src={pictureUrl(picture.id)}
      alt={label}
      className="size-full drop-shadow-[0_0.5cqh_0.8cqh_rgb(0_0_0/0.55)]"
    />
  ) : (
    <Silhouette label={label} color={person.wowClass ? CLASSES[person.wowClass].color : '#a9adb4'} />
  )
  return characterId ? (
    <Link to={`/personajes/${characterId}`} title={label} className={className} style={style}>
      {content}
    </Link>
  ) : (
    <span title={label} className={className} style={style}>
      {content}
    </span>
  )
}

const SILHOUETTE = { width: 260, height: 560, center: 0.5 }

/** Someone without a picture yet: a figure in a hood, with the color of the class. */
function Silhouette({ label, color }: { label: string; color: string }) {
  const cloak =
    'M130 8c-40 6-56 44-52 84 4 20 8 26 2 36-40 16-52 62-56 132-4 90-10 190-20 292h252c-10-102-16-202-20-292-4-70-16-116-56-132-6-10-2-16 2-36 4-40-12-78-52-84z'
  return (
    <svg viewBox="0 0 260 560" role="img" aria-label={label} className="size-full">
      <path d={cloak} fill={color} />
      <path d={cloak} fill="#101114" opacity=".68" />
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
