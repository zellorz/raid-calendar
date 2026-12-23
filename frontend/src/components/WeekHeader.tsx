import type { ReactNode } from 'react'
import { DAY, addDays, formatDuration, formatWeek } from '../lib/dates'
import type { Week } from '../lib/types'
import { useNow } from '../lib/useNow'
import { Link } from './ui'

type Props = { week: Week; path: '/' | '/saves'; title?: string; children?: ReactNode }

const WEEK = 7 * DAY
const linkClass =
  'flex min-h-11 items-center rounded border border-edge px-3 transition-colors hover:bg-raised sm:px-4'

function weekName(offset: number): string {
  if (offset === 0) return 'Semana actual'
  if (offset === 1) return 'Semana que viene'
  if (offset === -1) return 'Semana pasada'
  return offset > 0 ? `Dentro de ${offset} semanas` : `Hace ${-offset} semanas`
}

export default function WeekHeader({ week, path, title, children }: Props) {
  const now = useNow()
  const start = Date.parse(week.starts_at)
  const offset = -Math.floor((now - start) / WEEK) // 0 is the week we are in
  const nextReset = start + (1 - offset) * WEEK
  const to = (date: string) => `${path}?semana=${date}`

  return (
    <header>
      {/* Above the title, which can be long, so the buttons stay under the finger from week to week */}
      <div className="mb-6 flex flex-wrap items-center gap-1.5 sm:gap-2">
        <Link to={to(addDays(week.week, -7))} className={linkClass}>
          <Arrow d="m15 5-7 7 7 7" />
          <span className="max-sm:sr-only">Anterior</span>
        </Link>
        {offset === 0 ? (
          // It keeps its place, so the next button doesn't move either
          <span className={`${linkClass} pointer-events-none opacity-40`}>Semana actual</span>
        ) : (
          <Link to={path} className={linkClass}>
            Semana actual
          </Link>
        )}
        <Link to={to(addDays(week.week, 7))} className={linkClass}>
          <span className="max-sm:sr-only">Siguiente</span>
          <Arrow d="m9 5 7 7-7 7" />
        </Link>
        {children && <div className="ml-auto">{children}</div>}
      </div>
      <p className={`mb-1.5 font-semibold ${offset === 0 ? 'text-accent' : 'text-soft'}`}>
        {weekName(offset)}
        {title && `, ${formatWeek(week.week)}`}
      </p>
      <h1
        // With two months it is much longer: smaller, it still fits in one line of a phone
        className={`font-display leading-9 font-bold sm:text-5xl sm:leading-none ${
          !title && formatWeek(week.week).length > 24 ? 'text-[1.625rem]' : 'text-4xl'
        }`}
      >
        {title ?? formatWeek(week.week)}
      </h1>
      <p className="mt-2 text-soft">
        Próximo reset en{' '}
        <strong className="font-semibold text-ink">{formatDuration(nextReset - now)}</strong>{' '}
        <span className="text-muted">(miércoles a las 05:00)</span>
      </p>
    </header>
  )
}

function Arrow({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" className="size-5 sm:hidden" aria-hidden="true">
      <path d={d} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  )
}
