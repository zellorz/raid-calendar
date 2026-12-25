import { USUAL_TIME, addDays, formatDate, isLateTime, type Dates } from '../lib/dates'
import type { SpecialDay } from '../lib/types'
import TimeField from './TimeField'

type Props = {
  week: string // the Wednesday it starts on
  from?: string // the days before it cannot be chosen
  specialDays?: SpecialDay[]
  value: Dates
  onChange: (value: Dates) => void
}

/** Choose one or several days of a week, each with its time. */
export default function DatesField({ week, from = week, specialDays = [], value, onChange }: Props) {
  const days = Array.from({ length: 7 }, (_, index) => addDays(week, index))
  const chosen = days.filter((day) => day in value)

  function toggle(day: string) {
    if (day in value) {
      onChange(Object.fromEntries(Object.entries(value).filter(([other]) => other !== day)))
    } else {
      // The last time in the list is the most likely one
      onChange({ ...value, [day]: value[chosen.at(-1) ?? ''] ?? USUAL_TIME })
    }
  }

  return (
    <fieldset>
      <legend className="mb-1.5 text-muted">Días: elige uno o varios</legend>
      <div className="grid grid-cols-7 gap-1">
        {days.map((day) => (
          <button
            key={day}
            type="button"
            aria-pressed={day in value}
            aria-label={formatDate(day, { weekday: 'long', day: 'numeric', month: 'long' })}
            disabled={day < from}
            onClick={() => toggle(day)}
            className={`flex min-h-14 flex-col items-center justify-center rounded border leading-tight transition-colors disabled:opacity-40 ${
              day in value
                ? 'border-accent bg-accent font-semibold text-ground'
                : 'border-edge not-disabled:hover:bg-raised'
            }`}
          >
            <span className="text-sm capitalize">{formatDate(day, { weekday: 'short' })}</span>
            <span className="font-display text-xl leading-none font-semibold">
              {formatDate(day, { day: 'numeric' })}
            </span>
          </button>
        ))}
      </div>
      {chosen.length > 0 && (
        <ul className="mt-3 flex flex-col gap-2">
          {chosen.map((day) => {
            const name = formatDate(day, { weekday: 'long', day: 'numeric' }).replace(',', '')
            const special = specialDays.find((other) => other.day === day)
            return (
              <li key={day} className="grid grid-cols-[1fr_7rem] items-center gap-3">
                <span className="leading-tight">
                  <span className="inline-block first-letter:uppercase">{name}</span>
                  {special && (
                    <span className="block text-sm text-accent">Ojo, es {special.title}</span>
                  )}
                  {isLateTime(value[day]) && (
                    <span className="block text-sm text-muted">
                      De madrugada, ya{' '}
                      {formatDate(addDays(day, 1), { weekday: 'long', day: 'numeric' }).replace(',', '')}
                    </span>
                  )}
                </span>
                <TimeField
                  label={`Hora del ${name}`}
                  value={value[day]}
                  onChange={(time) => onChange({ ...value, [day]: time })}
                />
              </li>
            )
          })}
        </ul>
      )}
    </fieldset>
  )
}
