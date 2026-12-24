import type { ReactNode } from 'react'
import { ANSWERS } from '../lib/answers'
import type { AppData } from '../lib/context'
import { addDays, dayIndex, formatDate, formatTime, isOver, toLocalInput } from '../lib/dates'
import {
  INSTANCE_BG,
  INSTANCE_BORDER,
  INSTANCE_TEXT,
  INSTANCE_TINT,
  bestOptions,
  deadBosses,
  getRoster,
  wasDone,
} from '../lib/roster'
import type { Instance, InstanceSlug, Raid } from '../lib/types'
import { useNow } from '../lib/useNow'
import { AnswerIcon } from './AnswerButtons'
import { Link } from './ui'

type Props = { data: AppData; onCreate: (day: string, instance: InstanceSlug) => void }

const columns = 'grid grid-cols-7 gap-1 md:grid-cols-[8.5rem_repeat(7,minmax(0,1fr))] md:gap-2'

/** The week as a poll: a row for each raid and a column for each day. What was done is an outline,
 * and among the dates to vote for the one with more people is the only solid one. */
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
              {index === today ? 'Hoy' : formatDate(day, { weekday: 'short' })}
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
        const open = raids.filter((raid) => !wasDone(raid) && !isOver(raid.starts_at))
        const part = open[0]?.part ?? 1
        return (
          <div key={instance.slug} className={columns}>
            <h2 className="col-span-full flex items-baseline gap-x-2 leading-tight md:col-span-1 md:flex-col md:justify-center">
              <span
                className={`font-display text-xl leading-tight font-semibold ${INSTANCE_TEXT[instance.slug]}`}
              >
                {instance.name}
              </span>
              {part > 1 && <span className="text-soft">Falta la parte {part}</span>}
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
                      // With only one date there is nothing to choose: it is the one
                      isBest={best.has(raid.id) || (open.length === 1 && open[0] === raid)}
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
  const { count } = getRoster(raid, players)
  const done = wasDone(raid)
  const over = isOver(raid.starts_at)
  const mine = raid.signups.find((signup) => signup.player_id === me.id)
  const isLate = toLocalInput(raid.starts_at, meta.timezone).slice(0, 10) !== day

  let look = `${INSTANCE_TINT[slug]} text-ink hover:brightness-130`
  let summary: ReactNode = (
    <>
      {count}
      <span className="max-md:hidden"> de {instance.size}</span>
    </>
  )
  if (done) {
    look = `border-2 ${INSTANCE_BORDER[slug]} hover:bg-raised`
    summary = `${deadBosses(raid).size}/${instance.bosses.length}`
  } else if (over) {
    look = 'border border-dashed border-edge text-muted hover:bg-raised'
    summary = '¿Log?'
  } else if (isBest) {
    look = `${INSTANCE_BG[slug]} text-ground hover:brightness-110`
  }

  return (
    <Link
      to={`/raid/${raid.id}`}
      className={`flex grow flex-col rounded-sm p-1 leading-tight max-md:items-center md:px-2.5 md:py-1.5 ${look}`}
    >
      <span className="flex w-full justify-between gap-1 max-md:justify-center max-md:text-sm">
        {done ? (
          <span className={`font-semibold ${INSTANCE_TEXT[slug]}`}>Hecha</span>
        ) : (
          <span>
            {formatTime(raid.starts_at, meta.timezone)}
            {isLate && <span className="block text-sm">madrugada</span>}
          </span>
        )}
        {!done && !over && mine && (
          <span className={`max-md:hidden ${isBest ? '' : ANSWERS[mine.status].text}`}>
            <span className="sr-only">Tu respuesta: {ANSWERS[mine.status].label}. </span>
            <AnswerIcon status={mine.status} className="size-4" />
          </span>
        )}
      </span>
      <strong className="mt-auto font-display text-xl leading-tight font-semibold">
        <span className="sr-only">{done ? 'Bosses: ' : over ? '' : 'Van: '}</span>
        {summary}
      </strong>
    </Link>
  )
}
