import type { ReactNode } from 'react'
import { addDays, formatWeek } from '../lib/dates'
import type { Week } from '../lib/types'
import { Link } from './ui'

type Props = { week: Week; path: '/' | '/saves'; title?: string; children?: ReactNode }

const linkClass =
  'flex min-h-11 items-center rounded border border-edge px-4 transition-colors hover:bg-raised'

export default function WeekHeader({ week, path, title, children }: Props) {
  const to = (date: string) => `${path}?semana=${date}`
  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="font-display text-4xl leading-none font-bold sm:text-5xl">
          {title ?? formatWeek(week.week)}
        </h1>
        <p className="mt-2 text-muted">
          {title ? `Semana del ${formatWeek(week.week)}. ` : ''}
          {week.is_current ? 'Esta semana, hasta el reset del miércoles a las 05:00.' : ''}
          {!week.is_current && !title ? 'De miércoles a miércoles, con el reset a las 05:00.' : ''}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Link to={to(addDays(week.week, -7))} className={linkClass}>
          Anterior
        </Link>
        {!week.is_current && (
          <Link to={path} className={linkClass}>
            Hoy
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
