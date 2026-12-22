import type { ReactNode } from 'react'
import { DAY, addDays, formatDuration, formatWeek } from '../lib/dates'
import type { Week } from '../lib/types'
import { useNow } from '../lib/useNow'
import { Link } from './ui'

type Props = { week: Week; path: '/' | '/saves'; title?: string; children?: ReactNode }

const WEEK = 7 * DAY
const linkClass =
  'flex min-h-11 items-center rounded border border-edge px-4 transition-colors hover:bg-raised'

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
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <p className={`mb-1.5 font-semibold ${offset === 0 ? 'text-accent' : 'text-soft'}`}>
          {weekName(offset)}
          {title && `, ${formatWeek(week.week)}`}
        </p>
        <h1 className="font-display text-4xl leading-none font-bold sm:text-5xl">
          {title ?? formatWeek(week.week)}
        </h1>
        <p className="mt-2 text-soft">
          Próximo reset en{' '}
          <strong className="font-semibold text-ink">{formatDuration(nextReset - now)}</strong>{' '}
          <span className="text-muted">(miércoles a las 05:00)</span>
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Link to={to(addDays(week.week, -7))} className={linkClass}>
          Anterior
        </Link>
        {offset !== 0 && (
          <Link to={path} className={linkClass}>
            Semana actual
          </Link>
        )}
        <Link to={to(addDays(week.week, 7))} className={linkClass}>
          Siguiente
        </Link>
        {children}
      </div>
    </header>
  )
}
