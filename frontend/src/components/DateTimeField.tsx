import { useState } from 'react'
import { parseTime } from '../lib/dates'
import { Field, fieldClass } from './ui'

type Props = {
  label: string
  value: string // "2026-12-26T21:30"
  onChange: (value: string) => void
}

const HALF_HOURS = Array.from(
  { length: 48 },
  (_, index) => `${String(Math.floor(index / 2)).padStart(2, '0')}:${index % 2 ? '30' : '00'}`,
)

/** Day and time. With a keyboard the time is typed; on a touch screen it is a list by half hours. */
export default function DateTimeField({ label, value, onChange }: Props) {
  const [date, time] = value.split('T')
  const [isTouch] = useState(() => window.matchMedia('(pointer: coarse)').matches)
  const [typed, setTyped] = useState(time)
  // A raid at 21:45 keeps its time when someone opens it on a phone
  const times = HALF_HOURS.includes(time) ? HALF_HOURS : [...HALF_HOURS, time].sort()

  return (
    <div className="grid grid-cols-[3fr_2fr] gap-3">
      <Field label={label}>
        <input
          type="date"
          className={fieldClass}
          value={date}
          onChange={(event) => onChange(`${event.target.value}T${time}`)}
          required
        />
      </Field>
      <Field label="Hora">
        {isTouch ? (
          <select
            className={fieldClass}
            value={time}
            onChange={(event) => onChange(`${date}T${event.target.value}`)}
          >
            {times.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </select>
        ) : (
          <input
            className={`${fieldClass} tabular-nums`}
            value={typed}
            placeholder="21:30"
            inputMode="numeric"
            autoComplete="off"
            maxLength={5}
            required
            onFocus={(event) => event.target.select()}
            onChange={(event) => {
              const parsed = parseTime(event.target.value)
              setTyped(event.target.value)
              event.target.setCustomValidity(parsed ? '' : 'Escribe la hora así: 21:30')
              if (parsed) onChange(`${date}T${parsed}`)
            }}
            // "2130" becomes "21:30"
            onBlur={() => setTyped(parseTime(typed) ?? typed)}
          />
        )}
      </Field>
    </div>
  )
}
