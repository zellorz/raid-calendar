import { useState } from 'react'
import { api } from '../lib/api'
import type { AppData } from '../lib/context'
import { USUAL_TIME, dayIndex, addDays } from '../lib/dates'
import { navigate } from '../lib/router'
import type { InstanceSlug } from '../lib/types'
import { useAction } from '../lib/useAction'
import TimeField from './TimeField'
import { Button, Dialog, ErrorText, Field, fieldClass } from './ui'

/** Only for the admin: one raid in any day, also of weeks that have passed. */
export default function AdminRaidDialog({ data, onClose }: { data: AppData; onClose: () => void }) {
  const { meta, me, week } = data
  const [instance, setInstance] = useState<InstanceSlug>('barrow_deeps')
  const [day, setDay] = useState(() => {
    const today = dayIndex(new Date().toISOString(), week.starts_at)
    return today >= 0 && today < 7 ? addDays(week.week, today) : week.week
  })
  const [time, setTime] = useState(USUAL_TIME)
  const [notes, setNotes] = useState('')
  const { busy, error, run } = useAction()

  return (
    <Dialog title="Crear raid" onClose={onClose}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault()
          void run(async () => {
            // The date as it is: at 01:00 it is really that day, and not the night before
            const [raid] = await api.createRaids({
              instance,
              dates: [`${day}T${time}`],
              notes,
              player_id: me.id,
            })
            navigate(`/raid/${raid.id}`)
          })
        }}
      >
        <p className="text-soft">
          Cualquier día y hora, también de semanas pasadas. Si ya ha pasado, no se crea su canal de
          Discord, y solo la verás tú hasta que tenga log o bosses.
        </p>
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
        <div className="grid grid-cols-[1fr_7rem] gap-3">
          <Field label="Día">
            <input
              type="date"
              required
              className={fieldClass}
              value={day}
              onChange={(event) => setDay(event.target.value)}
            />
          </Field>
          <Field label="Hora">
            <TimeField value={time} onChange={setTime} />
          </Field>
        </div>
        <Field label="Notas (opcional)">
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
          <Button type="submit" variant="primary" disabled={busy || !day}>
            Crear raid
          </Button>
          <Button onClick={onClose}>Cancelar</Button>
        </div>
      </form>
    </Dialog>
  )
}
