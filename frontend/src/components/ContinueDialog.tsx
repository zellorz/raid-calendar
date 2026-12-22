import { useState } from 'react'
import { api } from '../lib/api'
import { DAY, toLocalInput } from '../lib/dates'
import { navigate } from '../lib/router'
import type { Instance, Raid } from '../lib/types'
import { useAction } from '../lib/useAction'
import BossList from './BossList'
import { Button, Dialog, ErrorText, Field, fieldClass } from './ui'

type Props = { raid: Raid; instance: Instance; timezone: string; onClose: () => void }

/** Close an unfinished raid and create the next day, in one step. */
export default function ContinueDialog({ raid, instance, timezone, onClose }: Props) {
  const [kills, setKills] = useState(raid.kills)
  const [startsAt, setStartsAt] = useState(() =>
    toLocalInput(new Date(Date.parse(raid.starts_at) + DAY).toISOString(), timezone),
  )
  const { busy, error, run } = useAction()

  return (
    <Dialog title="Seguir otro día" onClose={onClose}>
      <form
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault()
          void run(async () => {
            const next = await api.continueRaid(raid.id, { starts_at: startsAt, bosses: kills })
            navigate(`/raid/${next.id}`)
          })
        }}
      >
        <div>
          <p className="mb-1 text-muted">¿Qué bosses han caído?</p>
          <BossList
            instance={instance}
            kills={kills}
            earlier={raid.earlier_kills}
            logs={raid.boss_logs}
            onChange={setKills}
          />
        </div>
        <Field label="¿Cuándo seguís? Antes del reset del miércoles a las 05:00">
          <input
            type="datetime-local"
            className={fieldClass}
            value={startsAt}
            onChange={(event) => setStartsAt(event.target.value)}
            required
          />
        </Field>
        <ErrorText>{error}</ErrorText>
        <div className="flex gap-2">
          <Button type="submit" variant="primary" disabled={busy}>
            Crear la parte {raid.part + 1}
          </Button>
          <Button onClick={onClose}>Cancelar</Button>
        </div>
      </form>
    </Dialog>
  )
}
