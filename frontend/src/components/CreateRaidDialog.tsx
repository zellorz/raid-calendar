import { useState } from 'react'
import { api } from '../lib/api'
import type { AppData } from '../lib/context'
import { USUAL_TIME, formatWeek, toDateTimes, type Dates } from '../lib/dates'
import type { InstanceSlug } from '../lib/types'
import { useAction } from '../lib/useAction'
import DatesField from './DatesField'
import { Button, Dialog, ErrorText, Field, fieldClass } from './ui'

type Props = {
  data: AppData
  day: string | null
  time?: string
  instance?: InstanceSlug // the row that was tapped
  onClose: () => void
}

/** One raid, or several dates of the same one to see which suits people best. */
export default function CreateRaidDialog({
  data,
  day,
  time = USUAL_TIME,
  instance: first = 'barrow_deeps',
  onClose,
}: Props) {
  const { meta, week, me, refresh } = data
  const [instance, setInstance] = useState<InstanceSlug>(first)
  const [dates, setDates] = useState<Dates>(day ? { [day]: time } : {})
  const [notes, setNotes] = useState('')
  const { busy, error, run } = useAction()
  const count = Object.keys(dates).length

  return (
    <Dialog title="Crear raid" onClose={onClose}>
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
            Semana del {formatWeek(week.week)}. Para otra, ciérralo y cambia de semana.
          </p>
          <DatesField week={week.week} value={dates} onChange={setDates} />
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
            {count > 1 ? `Crear ${count} fechas` : 'Crear raid'}
          </Button>
          <Button onClick={onClose}>Cancelar</Button>
        </div>
      </form>
    </Dialog>
  )
}
