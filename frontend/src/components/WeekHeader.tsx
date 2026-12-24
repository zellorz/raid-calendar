import type { ReactNode } from 'react'
import { DAY, addDays, formatDuration, formatWeek } from '../lib/dates'
import type { Week } from '../lib/types'
import { useNow } from '../lib/useNow'
import { Link } from './ui'

type Props = {
  week: Week
  path: '/' | '/saves' | '/horarios'
  title?: string
  hasPast?: boolean // false where past weeks say nothing
  children?: ReactNode
}

const WEEK = 7 * DAY
const arrowClass =
  'flex size-11 items-center justify-center rounded border border-edge transition-colors hover:bg-raised'

function weekName(offset: number): string {
  if (offset === 0) return 'Semana actual'
  if (offset === 1) return 'Semana que viene'
  if (offset === -1) return 'Semana pasada'
  return offset > 0 ? `Dentro de ${offset} semanas` : `Hace ${-offset} semanas`
}

export default function WeekHeader({ week, path, title, hasPast = true, children }: Props) {
  const now = useNow()
  const start = Date.parse(week.starts_at)
  const offset = -Math.floor((now - start) / WEEK) // 0 is the week we are in
  const nextReset = start + (1 - offset) * WEEK
  const to = (date: string) => `${path}?semana=${date}`

  const dates = formatWeek(week.week)

  return (
    <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div>
        {title && (
          <h1 className="mb-4 font-display text-4xl leading-9 font-bold sm:text-5xl sm:leading-none">
            {title}
          </h1>
        )}
        <p className="mb-2 flex flex-wrap gap-x-3 font-semibold">
          <span className={offset === 0 ? 'text-accent' : 'text-soft'}>{weekName(offset)}</span>
          {offset !== 0 && (
            <Link to={path} className="text-accent underline">
              Volver a la semana actual
            </Link>
          )}
        </p>
        <div className="flex items-center gap-3 sm:gap-4">
          {/* Before the dates, which can be long, so they stay under the pointer from week to week */}
          <nav aria-label="Cambiar de semana" className="flex gap-1.5">
            {hasPast || offset > 0 ? (
              <Link
                to={to(addDays(week.week, -7))}
                className={arrowClass}
                aria-label="Semana anterior"
                title="Semana anterior"
              >
                <Arrow d="m15 5-7 7 7 7" />
              </Link>
            ) : (
              <span className={`${arrowClass} pointer-events-none opacity-30`}>
                <Arrow d="m15 5-7 7 7 7" />
              </span>
            )}
            <Link
              to={to(addDays(week.week, 7))}
              className={arrowClass}
              aria-label="Semana siguiente"
              title="Semana siguiente"
            >
              <Arrow d="m9 5 7 7-7 7" />
            </Link>
          </nav>
          {title ? (
            <p className="font-display text-2xl leading-none font-semibold">{dates}</p>
          ) : (
            <h1
              className={`font-display leading-none font-bold sm:text-5xl ${
                dates.length > 24 ? 'text-2xl' : 'text-3xl'
              }`}
            >
              {dates}
            </h1>
          )}
        </div>
        <p className="mt-2.5 text-soft">
          Próximo reset en{' '}
          <strong className="font-semibold text-ink">{formatDuration(nextReset - now)}</strong>
        </p>
      </div>
      {children}
    </header>
  )
}

function Arrow({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true">
      <path d={d} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  )
}
