import { useState } from 'react'
import { api } from '../lib/api'
import type { AppData } from '../lib/context'
import { USUAL_TIME, addDays, dayIndex, formatWeek, toDateTimes, type Dates } from '../lib/dates'
import type { InstanceSlug } from '../lib/types'
import { useAction } from '../lib/useAction'
import DatesField from './DatesField'
import { Button, Dialog, ErrorText, Field, fieldClass } from './ui'

type Props = {
  data: AppData
  week?: string // by default, the one on the screen
  day: string | null
  time?: string
  onClose: () => void
}

/** One raid, or several dates of the same one to see which suits people best. */
export default function CreateRaidDialog({
  data,
  week = data.week.week,
  day,
  time = USUAL_TIME,
  onClose,
}: Props) {
  const { meta, me, refresh } = data
  const [instance, setInstance] = useState<InstanceSlug>('barrow_deeps')
  const [dates, setDates] = useState<Dates>(day ? { [day]: time } : {})
  const [notes, setNotes] = useState('')
  const { busy, error, run } = useAction()
  // Until 05:00 we are still in the night before, like in the calendar
  const [today] = useState(() =>
    addDays(data.week.week, dayIndex(new Date().toISOString(), data.week.starts_at)),
  )
  const count = Object.keys(dates).length

  return (
    <Dialog title="Proponer fechas" onClose={onClose}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault()
          void run(async () => {
            await api.createRaids({ instance, dates: toDateTimes(dates), notes, player_id: me.id })
            await refresh()
            onClose()
          })
        }}
      >
        <Field label="Raid">
          <select
            className={fieldClass}
            value={instance}
            onChange={(event) => setInstance(event.target.value as InstanceSlug)}
          >
            {meta.instances.map((option) => (
              <option key={option.slug} value={option.slug}>
                {option.name} ({option.size})
              </option>
            ))}
          </select>
        </Field>
        <div>
          <p className="mb-2 text-soft">
            Semana del {formatWeek(week)}.
          </p>
          <DatesField
            week={week}
            from={today}
            specialDays={data.week.special_days}
            value={dates}
            onChange={setDates}
          />
        </div>
        <Field label={count > 1 ? 'Notas para todas (opcional)' : 'Notas (opcional)'}>
          <textarea
            className={`${fieldClass} py-2`}
            rows={2}
            maxLength={1000}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
          />
        </Field>
        <ErrorText>{error}</ErrorText>
        <div className="flex gap-2">
          <Button type="submit" variant="primary" disabled={busy || count === 0}>
            {count > 1 ? `Proponer ${count} fechas` : 'Proponer fecha'}
          </Button>
          <Button onClick={onClose}>Cancelar</Button>
        </div>
      </form>
    </Dialog>
  )
}
