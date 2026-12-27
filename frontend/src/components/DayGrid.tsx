import { useState, type MouseEvent, type ReactNode } from 'react'
import type { AppData } from '../lib/context'
import { addDays, dayIndex, formatDate } from '../lib/dates'
import type { SpecialDay } from '../lib/types'
import { useNow } from '../lib/useNow'
import SpecialDayPopup, { SpecialDayPicture } from './SpecialDays'

type Props = {
  data: AppData
  label: string
  header: ReactNode // over the days, so that they have the whole width
  hasSpecialDays?: boolean
  fadesPast?: boolean // where a day that has passed has nothing left to do
  children: (isOn: (entry: { starts_at: string }) => boolean, day: string) => ReactNode
}

const columns = 'grid grid-cols-[repeat(7,minmax(0,1fr))] gap-1 md:gap-2'
const off = 'opacity-30 grayscale'

/** The seven days of a week, one next to another, and what goes in each one. */
export default function DayGrid({
  data,
  label,
  header,
  hasSpecialDays = false,
  fadesPast = false,
  children,
}: Props) {
  const { week } = data
  // Like the reset, a day lasts until 05:00: at 01:00 we are still in the raid of last night
  const today = dayIndex(new Date(useNow()).toISOString(), week.starts_at)
  const days = Array.from({ length: 7 }, (_, index) => addDays(week.week, index))
  // Only in the week in course: in one that has passed, everything would be off
  const isOff = (index: number) => fadesPast && index < today && today < days.length
  const specialDays = hasSpecialDays ? week.special_days : []
  const [open, setOpen] = useState<{ day: string; anchor: DOMRect } | null>(null)
  const openDay = (special: SpecialDay) => (event: MouseEvent<HTMLElement>) =>
    setOpen({ day: special.day, anchor: event.currentTarget.getBoundingClientRect() })

  return (
    <section aria-label={label} className="flex flex-col gap-2">
      <div className="mb-1 flex flex-wrap items-center gap-x-6 gap-y-2">{header}</div>
      <div className={columns}>
        {days.map((day, index) => (
          <div
            key={day}
            aria-current={index === today ? 'date' : undefined}
            className={`flex flex-col items-center rounded py-1.5 leading-tight md:flex-row md:items-baseline md:justify-between md:px-3 ${
              index === today ? 'bg-accent text-ground' : index < today ? 'text-muted' : ''
            } ${isOff(index) ? 'opacity-40' : ''}`}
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
      {/* In a phone there is no room for a column, so they go above the raids */}
      {specialDays.map((special) => (
        <button
          key={special.day}
          type="button"
          onClick={openDay(special)}
          className={`relative isolate flex min-h-16 items-end overflow-hidden rounded px-3 py-2 text-left md:hidden ${
            isOff(days.indexOf(special.day)) ? off : ''
          }`}
        >
          <span className="absolute inset-0 -z-1">
            <SpecialDayPicture special={special} />
          </span>
          <span className="font-display text-xl leading-tight font-semibold">
            <span className="capitalize">{formatDate(special.day, { weekday: 'short' })}</span>{' '}
            {formatDate(special.day, { day: 'numeric' })}: {special.title}
          </span>
        </button>
      ))}
      <div className={columns}>
        {days.map((day, index) => {
          const special = specialDays.find((special) => special.day === day)
          return (
            <div
              key={day}
              className={`relative flex min-h-20 min-w-0 flex-col gap-1 rounded md:min-h-24 md:p-1 ${
                index === today
                  ? 'bg-raised'
                  : isOff(index)
                    ? 'bg-panel/25'
                    : index < today
                      ? 'bg-panel/50'
                      : 'bg-panel'
              }`}
            >
              {special && (
                // Under the raids of that day, which are higher
                <button
                  type="button"
                  onClick={openDay(special)}
                  aria-label={`${special.title}, ${formatDate(day, { weekday: 'long', day: 'numeric' })}`}
                  className={`absolute inset-0 z-1 overflow-hidden rounded transition hover:brightness-115 max-md:hidden ${
                    isOff(index) ? off : ''
                  }`}
                >
                  <SpecialDayPicture special={special} />
                </button>
              )}
              {children((entry) => dayIndex(entry.starts_at, week.starts_at) === index, day)}
              {special && (
                <span
                  aria-hidden="true"
                  className={`pointer-events-none relative z-2 mt-auto p-2 font-display text-2xl leading-none font-semibold hyphens-auto wrap-break-word [text-shadow:0_1px_4px_#000] max-md:hidden ${
                    isOff(index) ? 'opacity-40' : ''
                  }`}
                >
                  {special.title}
                </span>
              )}
            </div>
          )
        })}
      </div>
      <SpecialDayPopup
        special={specialDays.find((special) => special.day === open?.day)}
        anchor={open?.anchor ?? null}
        data={data}
        onClose={() => setOpen(null)}
      />
    </section>
  )
}
