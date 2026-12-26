import { useLayoutEffect, useRef, useState } from 'react'
import type { AppData } from '../lib/context'
import { addDays, dayIndex, formatDate, formatTime, toLocalInput } from '../lib/dates'
import { placePopup, popupBox } from '../lib/popover'
import { INSTANCE_BG, raidTitle } from '../lib/roster'
import { DAYS, HOURS, dayOf, hourOf, hourText, isAvailable, isUsualOnly, localMoment } from '../lib/schedule'
import type { Schedule } from '../lib/types'
import { useNow } from '../lib/useNow'
import CreateRaidDialog from './CreateRaidDialog'
import HourGrid from './HourGrid'
import { Button, Link } from './ui'

type Props = { schedules: Schedule[]; data: AppData }

/** How many people could come at each hour: the more, the brighter. */
export default function AvailabilityMap({ schedules, data }: Props) {
  const { meta, week, players } = data
  const popup = useRef<HTMLDivElement>(null)
  const cells = useRef(new Map<number, HTMLButtonElement>())
  const [chosen, setChosen] = useState<number | null>(null)
  // Apart from the popup, which closes when the dialog opens
  const [creating, setCreating] = useState<{ hour: number; week: string } | null>(null)
  const nowDate = new Date(useNow()).toISOString()
  const now = toLocalInput(nowDate, meta.timezone)
  const today = dayIndex(nowDate, week.starts_at)

  const counts = new Map(
    DAYS.flatMap((day) => HOURS.map((hour) => day * 24 + hour)).map((hour) => [
      hour,
      schedules.filter((schedule) => isAvailable(schedule, hour)).length,
    ]),
  )
  const most = Math.max(5, ...counts.values()) // with very few people, nothing is a great hour

  useLayoutEffect(() => {
    const cell = chosen === null ? undefined : cells.current.get(chosen)
    if (!popup.current || !cell) return
    popup.current.showPopover()
    placePopup(popup.current, cell.getBoundingClientRect(), 416)
  }, [chosen])

  /** The people, not their characters: which one they bring is decided in each raid. */
  const people = (hour: number) =>
    schedules
      .filter((schedule) => isAvailable(schedule, hour))
      .map((schedule) => ({
        id: schedule.player_id,
        name: players.find((player) => player.id === schedule.player_id)?.name ?? '',
        isUsual: isUsualOnly(schedule),
      }))
      .sort((a, b) => a.name.localeCompare(b.name))

  const dayName = (hour: number) =>
    formatDate(addDays(week.week, dayOf(hour)), { weekday: 'long', day: 'numeric' }).replace(',', '')
  const here = chosen === null ? [] : people(chosen)
  const isGone = chosen !== null && localMoment(week.week, chosen) <= now

  // The dates already proposed only leave a mark, to not propose another one on top
  const raidsAt = (hour: number) =>
    week.raids.filter(
      (raid) =>
        !raid.was_skipped &&
        hourOf(week.week, toLocalInput(raid.starts_at, meta.timezone)) === hour,
    )

  return (
    <>
      <HourGrid
        label="Cuánta gente puede a cada hora"
        day={(index) => (
          <DayName day={addDays(week.week, index)} isToday={index === today} />
        )}
        cell={(hour) => {
          const count = counts.get(hour)!
          const strength = count / most
          const raids = raidsAt(hour)
          const isPast = localMoment(week.week, hour + 1) <= now
          return (
            <button
              ref={(node) => {
                if (node) cells.current.set(hour, node)
                else cells.current.delete(hour)
              }}
              type="button"
              disabled={count === 0 && raids.length === 0}
              aria-label={`${dayName(hour)}, ${hourText(hour)}: ${count}${raids.length > 0 ? ', con raid' : ''}`}
              onClick={() => setChosen(hour)}
              className={`relative size-full overflow-hidden rounded-xs text-sm font-semibold tabular-nums ${
                strength > 0.55 ? 'text-ground' : 'text-ink'
              } ${count > 0 ? 'hover:brightness-120' : ''} ${isPast ? 'opacity-35' : ''} ${
                chosen === hour ? 'outline-2 outline-ink' : ''
              }`}
              style={{
                background: count
                  ? `color-mix(in oklab, var(--color-yes) ${Math.round(14 + 86 * strength)}%, var(--color-ground))`
                  : 'var(--color-ground)',
              }}
            >
              {count > 0 && count}
              {raids.length > 0 && (
                <span className="absolute inset-y-0 left-0 flex w-1.5 flex-col">
                  {raids.map((raid) => (
                    <span key={raid.id} className={`grow ${INSTANCE_BG[raid.instance]}`} />
                  ))}
                </span>
              )}
            </button>
          )
        }}
      />
      <div
        ref={popup}
        popover="auto"
        onToggle={(event) => event.newState === 'closed' && setChosen(null)}
        className={popupBox}
      >
        {chosen !== null && (
          <>
            <div className="mb-3 flex items-start justify-between gap-4">
              <h3 className="font-display text-2xl leading-tight font-semibold first-letter:uppercase">
                {dayName(chosen)}, {hourText(chosen)}
              </h3>
              <Button
                className="shrink-0"
                onClick={() =>
                  setCreating({ hour: chosen, week: isGone ? addDays(week.week, 7) : week.week })
                }
              >
                {isGone ? 'Proponer la semana que viene' : 'Proponer raid'}
              </Button>
            </div>
            {raidsAt(chosen).map((raid) => (
              <p key={raid.id} className="mb-2 flex items-center gap-2">
                <span className={`h-4 w-1.5 ${INSTANCE_BG[raid.instance]}`} />
                <Link to={`/raid/${raid.id}`} className="underline">
                  {raidTitle(raid, data.instances.get(raid.instance)!)}
                </Link>
                <span className="text-soft">{formatTime(raid.starts_at, meta.timezone)}</span>
              </p>
            ))}
            <p className="text-soft">
              {here.length === 0
                ? 'Nadie ha marcado esta hora.'
                : here.length === 1
                  ? '1 disponible'
                  : `${here.length} disponibles`}
            </p>
            <ul className="mt-2 grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-x-4 gap-y-1">
              {here.map((person) => (
                <li key={person.id} className="min-w-0 wrap-break-word">
                  <span className="font-semibold">{person.name}</span>
                  {person.isUsual && <span className="text-sm text-muted"> habitual</span>}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      {creating !== null && (
        <CreateRaidDialog
          data={data}
          week={creating.week}
          day={addDays(creating.week, dayOf(creating.hour))}
          time={hourText(creating.hour)}
          onClose={() => setCreating(null)}
        />
      )}
    </>
  )
}

export function DayName({ day, isToday = false }: { day: string; isToday?: boolean }) {
  return (
    <span
      className={`flex flex-col items-center rounded-sm py-1 leading-tight ${isToday ? 'bg-accent font-semibold text-ground' : ''}`}
    >
      <span className="text-sm capitalize">{formatDate(day, { weekday: 'short' })}</span>
      <span className="font-display text-xl leading-none font-semibold">
        {formatDate(day, { day: 'numeric' })}
      </span>
      {isToday && <span className="sr-only">hoy</span>}
    </span>
  )
}
