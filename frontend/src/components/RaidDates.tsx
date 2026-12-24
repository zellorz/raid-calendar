import { useContext } from 'react'
import { ANSWERS } from '../lib/answers'
import type { AppData } from '../lib/context'
import { formatDate, formatTime, isOver, toLocalInput } from '../lib/dates'
import {
  bestOptions,
  deadBosses,
  getRoster,
  needsAnswer,
  raidLook,
  wasDone,
} from '../lib/roster'
import { SheetsContext } from '../lib/sheetsContext'
import type { Raid } from '../lib/types'
import { AnswerIcon } from './AnswerButtons'
import PendingDot from './PendingDot'
import PeopleCount from './PeopleCount'
import { Link } from './ui'

/** The other parts and dates of a raid, with the same look as in the calendar. Once one of the dates
 * to go on is done, the others are not of this raid any more. */
export default function RaidDates({ raid, data }: { raid: Raid; data: AppData }) {
  const { week, players } = data
  const group = week.raids
    .filter((other) => other.instance === raid.instance && !other.was_skipped)
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
  const isOpen = (other: Raid) => !wasDone(other) && !isOver(other.starts_at)
  const best = bestOptions(group, players)

  const previous = group.filter((other) => other.id === raid.continues_id)
  const following = group.filter((other) => other.continues_id === raid.id)
  const next = following.some(wasDone) ? following.filter(wasDone) : following.filter(isOpen)
  const dates = isOpen(raid) ? group.filter(isOpen) : []

  const rows = [
    { title: 'Viene de', raids: previous },
    { title: 'Fechas', raids: dates.length > 1 ? dates : [] },
    { title: 'Continúa en', raids: next },
  ].filter((row) => row.raids.length > 0)
  if (rows.length === 0) return null

  return (
    <nav aria-label="Otras fechas de esta raid" className="flex flex-wrap gap-x-8 gap-y-4">
      {rows.map((row) => (
        <div key={row.title}>
          <h2 className="mb-1.5 text-muted">{row.title}</h2>
          <ul className="flex flex-wrap gap-2.5">
            {row.raids.map((other) => (
              <li key={other.id}>
                <DateLink
                  raid={other}
                  isCurrent={other.id === raid.id}
                  isBest={best.has(other.id)}
                  data={data}
                />
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  )
}

type DateLinkProps = { raid: Raid; isCurrent: boolean; isBest: boolean; data: AppData }

function DateLink({ raid, isCurrent, isBest, data }: DateLinkProps) {
  const { meta, me, players, instances } = data
  const sheets = useContext(SheetsContext)
  const instance = instances.get(raid.instance)!
  const day = toLocalInput(raid.starts_at, meta.timezone).slice(0, 10)
  const mine = raid.signups.find((signup) => signup.player_id === me.id)
  return (
    <Link
      to={`/raid/${raid.id}`}
      current={isCurrent}
      className={`relative flex min-h-12 items-center gap-3 rounded px-3.5 py-1.5 leading-tight ${raidLook(raid, isBest)} ${
        isCurrent ? 'outline-2 outline-offset-2 outline-ink' : ''
      }`}
    >
      <span>
        <strong className="block font-display text-xl leading-tight font-semibold capitalize">
          {formatDate(day, { weekday: 'short' })} {formatDate(day, { day: 'numeric' })}
        </strong>
        {formatTime(raid.starts_at, meta.timezone)}
      </span>
      <span className="font-display text-xl font-semibold whitespace-nowrap">
        {wasDone(raid) ? (
          `${deadBosses(raid).size}/${instance.bosses.length} bosses`
        ) : (
          <PeopleCount count={getRoster(raid, players).count} size={instance.size} />
        )}
      </span>
      {!wasDone(raid) && mine && (
        <span className={isBest ? '' : ANSWERS[mine.status].text}>
          <span className="sr-only">Tu respuesta: {ANSWERS[mine.status].label}</span>
          <AnswerIcon status={mine.status} className="size-4" />
        </span>
      )}
      {needsAnswer(raid, me, sheets.byId) && (
        <PendingDot className="absolute -top-1 -right-1 ring-2 ring-ground" />
      )}
    </Link>
  )
}
