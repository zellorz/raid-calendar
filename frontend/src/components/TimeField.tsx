import { useState } from 'react'
import { parseTime } from '../lib/dates'
import { fieldClass } from './ui'

type Props = {
  value: string // "21:30"
  onChange: (value: string) => void
  label?: string // when there is no visible one
}

const HALF_HOURS = Array.from(
  { length: 48 },
  (_, index) => `${String(Math.floor(index / 2)).padStart(2, '0')}:${index % 2 ? '30' : '00'}`,
)

/** With a keyboard the time is typed; on a touch screen it is a list by half hours. */
export default function TimeField({ value, onChange, label }: Props) {
  const [isTouch] = useState(() => window.matchMedia('(pointer: coarse)').matches)
  const [typed, setTyped] = useState(value)

  if (isTouch) {
    // A raid at 21:45 keeps its time when someone opens it on a phone
    const times = HALF_HOURS.includes(value) ? HALF_HOURS : [...HALF_HOURS, value].sort()
    return (
      <select
        aria-label={label}
        className={fieldClass}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {times.map((option) => (
          <option key={option}>{option}</option>
        ))}
      </select>
    )
  }
  return (
    <input
      aria-label={label}
      className={`${fieldClass} tabular-nums`}
      value={typed}
      placeholder="22:00"
      inputMode="numeric"
      autoComplete="off"
      maxLength={5}
      required
      onFocus={(event) => event.target.select()}
      onChange={(event) => {
        const parsed = parseTime(event.target.value)
        setTyped(event.target.value)
        event.target.setCustomValidity(parsed ? '' : 'Escribe la hora así: 22:00')
        if (parsed) onChange(parsed)
      }}
      // "2130" becomes "21:30"
      onBlur={() => setTyped(parseTime(typed) ?? typed)}
    />
  )
}
