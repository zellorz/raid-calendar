import TimeField from './TimeField'
import { Field, fieldClass } from './ui'

type Props = {
  label: string
  value: string // "2026-12-26T21:30"
  onChange: (value: string) => void
}

export default function DateTimeField({ label, value, onChange }: Props) {
  const [date, time] = value.split('T')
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
        <TimeField value={time} onChange={(next) => onChange(`${date}T${next}`)} />
      </Field>
    </div>
  )
}
