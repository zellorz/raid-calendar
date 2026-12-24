import { useLayoutEffect, useRef, useState } from 'react'
import type { AppData } from '../lib/context'
import { addDays, dayIndex, formatDate, toLocalInput } from '../lib/dates'
import { placePopup, popupBox } from '../lib/popover'
import { ROLES, activeCharacters, groupLabel, raidCharacters, type Member } from '../lib/roster'
import { DAYS, HOURS, dayOf, hourText, isAvailable, isUsualOnly, localMoment } from '../lib/schedule'
import type { Role, Schedule, SheetSummary } from '../lib/types'
import { useNow } from '../lib/useNow'
import CreateRaidDialog from './CreateRaidDialog'
import HourGrid from './HourGrid'
import MemberGroup from './MemberGroup'
import RoleIcon from './RoleIcon'
import { Button } from './ui'

type Props = { schedules: Schedule[]; data: AppData; sheets: Map<number, SheetSummary> }

type Person = Member & { role: Role | null }

/** How many people could come at each hour: the more, the brighter. */
export default function AvailabilityMap({ schedules, data, sheets }: Props) {
  const { meta, week, players } = data
  const popup = useRef<HTMLDivElement>(null)
  const cells = useRef(new Map<number, HTMLButtonElement>())
  const [chosen, setChosen] = useState<number | null>(null)
  // Apart from the popup, which closes when the dialog opens
  const [creating, setCreating] = useState<number | null>(null)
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
    placePopup(popup.current, cell.getBoundingClientRect(), 384)
  }, [chosen])

  const people = (hour: number): Person[] =>
    schedules
      .filter((schedule) => isAvailable(schedule, hour))
      .map((schedule) => {
        const player = players.find((other) => other.id === schedule.player_id)!
        // The one they usually bring: the first one that can raid
        const character = raidCharacters(player, sheets)[0] ?? activeCharacters(player)[0]
        return {
          key: String(player.id),
          name: character?.name ?? player.name,
          wowClass: character?.wow_class,
          role: character?.role ?? null,
          note: isUsualOnly(schedule, hour) ? 'habitual' : undefined,
        }
      })

  const dayName = (hour: number) =>
    formatDate(addDays(week.week, dayOf(hour)), { weekday: 'long', day: 'numeric' }).replace(',', '')
  const here = chosen === null ? [] : people(chosen)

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
          const isPast = localMoment(week.week, hour + 1) <= now
          return (
            <button
              ref={(node) => {
                if (node) cells.current.set(hour, node)
                else cells.current.delete(hour)
              }}
              type="button"
              disabled={count === 0}
              aria-label={`${dayName(hour)}, ${hourText(hour)}: ${count}`}
              onClick={() => setChosen(hour)}
              className={`size-full rounded-xs text-sm font-semibold tabular-nums ${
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
              {localMoment(week.week, chosen) > now && (
                <Button className="shrink-0" onClick={() => setCreating(chosen)}>
                  Proponer raid
                </Button>
              )}
            </div>
            <div className="flex flex-col divide-y divide-line">
              {[...ROLES, null].map((role) => {
                const members = here.filter((person) => person.role === role)
                return (
                  members.length > 0 && (
                    <MemberGroup
                      key={role}
                      icon={role && <RoleIcon role={role} className="size-4" />}
                      label={groupLabel(role)}
                      members={members}
                    />
                  )
                )
              })}
            </div>
          </>
        )}
      </div>
      {creating !== null && (
        <CreateRaidDialog
          data={data}
          day={addDays(week.week, dayOf(creating))}
          time={hourText(creating)}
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
