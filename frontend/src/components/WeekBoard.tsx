import { useContext } from 'react'
import { ANSWERS } from '../lib/answers'
import type { AppData } from '../lib/context'
import { addDays, dayIndex, formatDate, formatTime, isOver, toLocalInput } from '../lib/dates'
import {
  INSTANCE_TEXT,
  bestOptions,
  deadBosses,
  getRoster,
  needsAnswer,
  raidLook,
  wasDone,
} from '../lib/roster'
import { SheetsContext } from '../lib/sheetsContext'
import type { Instance, InstanceSlug, Raid } from '../lib/types'
import { useNow } from '../lib/useNow'
import { AnswerIcon } from './AnswerButtons'
import BossBar from './BossBar'
import PendingDot from './PendingDot'
import PeopleCount from './PeopleCount'
import RaidScene from './RaidScene'
import { Link } from './ui'

type Props = { data: AppData; onCreate: (day: string, instance: InstanceSlug) => void }

const columns = 'grid grid-cols-7 gap-1 md:grid-cols-[8.5rem_repeat(7,minmax(0,1fr))] md:gap-2'

/** The week as a poll: a row for each raid and a column for each day. What was done shows its
 * place and how many bosses fell, and among the dates to vote for the one with more people is the only solid one. */
export default function WeekBoard({ data, onCreate }: Props) {
  const { meta, week, players } = data
  // Like the reset, a day lasts until 05:00: at 01:00 we are still in the raid of last night
  const today = dayIndex(new Date(useNow()).toISOString(), week.starts_at)
  const days = Array.from({ length: 7 }, (_, index) => addDays(week.week, index))
  const shown = week.raids.filter((raid) => !raid.was_skipped)

  return (
    <section aria-label="Calendario de la semana" className="flex flex-col gap-3 md:gap-2">
      <div className={columns}>
        <span className="hidden md:block" />
        {days.map((day, index) => (
          <div
            key={day}
            aria-current={index === today ? 'date' : undefined}
            className={`flex flex-col items-center rounded py-1.5 leading-tight md:flex-row md:items-baseline md:justify-between md:px-3 ${
              index === today ? 'bg-accent text-ground' : index < today ? 'text-muted' : ''
            }`}
          >
            <span className={`capitalize max-md:text-sm ${index === today ? 'font-semibold' : ''}`}>
              {formatDate(day, { weekday: 'short' })}
              {index === today && <span className="sr-only">, hoy</span>}
            </span>
            <span className="font-display text-2xl leading-none font-semibold">
              {formatDate(day, { day: 'numeric' })}
            </span>
          </div>
        ))}
      </div>
      {meta.instances.map((instance) => {
        const raids = shown.filter((raid) => raid.instance === instance.slug)
        const best = bestOptions(raids, players)
        return (
          <div key={instance.slug} className={columns}>
            <h2 className="col-span-full flex items-baseline gap-x-2 leading-tight md:col-span-1 md:flex-col md:justify-center">
              <span
                className={`font-display text-xl leading-tight font-semibold ${INSTANCE_TEXT[instance.slug]}`}
              >
                {instance.name}
              </span>
            </h2>
            {days.map((day, index) => {
              const here = raids.filter(
                (raid) => dayIndex(raid.starts_at, week.starts_at) === index,
              )
              return (
                <div
                  key={day}
                  className={`flex min-h-20 flex-col gap-1 rounded md:min-h-24 md:p-1 ${
                    index === today ? 'bg-raised' : index < today ? 'bg-panel/50' : 'bg-panel'
                  }`}
                >
                  {here.map((raid) => (
                    <Cell
                      key={raid.id}
                      raid={raid}
                      instance={instance}
                      day={day}
                      isBest={best.has(raid.id)}
                      data={data}
                    />
                  ))}
                  {here.length === 0 && (
                    <button
                      type="button"
                      aria-label={`Proponer ${instance.name} el ${formatDate(day, { weekday: 'long', day: 'numeric' }).replace(',', '')}`}
                      onClick={() => onCreate(day, instance.slug)}
                      className="grow rounded-sm text-xl text-edge transition-colors hover:bg-raised hover:text-ink"
                    >
                      {index < today ? '' : '+'}
                    </button>
                  )}
                </div>
              )
            })}
          </div>
        )
      })}
    </section>
  )
}

type CellProps = { raid: Raid; instance: Instance; day: string; isBest: boolean; data: AppData }

function Cell({ raid, instance, day, isBest, data }: CellProps) {
  const { meta, me, players } = data
  const { slug } = instance
  const sheets = useContext(SheetsContext)
  const { count } = getRoster(raid, players)
  const done = wasDone(raid)
  const over = isOver(raid.starts_at)
  const mine = raid.signups.find((signup) => signup.player_id === me.id)
  const isLate = toLocalInput(raid.starts_at, meta.timezone).slice(0, 10) !== day

  if (done) {
    const dead = deadBosses(raid).size
    const total = instance.bosses.length
    return (
      <Link
        to={`/raid/${raid.id}`}
        className="group relative isolate flex grow flex-col overflow-hidden rounded-sm p-1 leading-tight max-md:text-center md:px-2.5 md:py-1.5"
      >
        <span className="absolute inset-0 -z-1 transition group-hover:brightness-140">
          <RaidScene instance={slug} isBand />
          <span className="absolute inset-0 bg-ground/65" />
        </span>
        <span className={`font-semibold max-md:text-sm ${INSTANCE_TEXT[slug]}`}>
          {/* The other text doesn't fit in a phone */}
          <span className={dead === total ? 'md:hidden' : ''}>Hecha</span>
          {dead === total && <span className="max-md:hidden">Raid cleared!</span>}
        </span>
        <span className="mt-auto">
          <BossBar instance={slug} dead={dead} total={total} />
        </span>
      </Link>
    )
  }

  return (
    <Link
      to={`/raid/${raid.id}`}
      className={`relative flex grow flex-col rounded-sm p-1 leading-tight max-md:items-center md:px-2.5 md:py-1.5 ${raidLook(raid, isBest)}`}
    >
      <span className="flex w-full justify-between gap-1 max-md:justify-center max-md:text-sm">
        <span>
          {formatTime(raid.starts_at, meta.timezone)}
          {isLate && <span className="block text-sm">madrugada</span>}
        </span>
        {!over && mine && (
          <span className={`max-md:hidden ${isBest ? '' : ANSWERS[mine.status].text}`}>
            <span className="sr-only">Tu respuesta: {ANSWERS[mine.status].label}. </span>
            <AnswerIcon status={mine.status} className="size-4" />
          </span>
        )}
      </span>
      {needsAnswer(raid, me, sheets.byId) && (
        // Over a solid color, yellow needs an edge
        <PendingDot className="absolute top-1 right-1 ring-2 ring-ground max-md:-top-1 max-md:-right-1 md:top-2.5 md:right-2.5" />
      )}
      <strong className="mt-auto font-display text-xl leading-tight font-semibold">
        {over ? '¿Log?' : <PeopleCount count={count} size={instance.size} isTight />}
      </strong>
    </Link>
  )
}
