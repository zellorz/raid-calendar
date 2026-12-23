import { useState } from 'react'
import { api } from '../lib/api'
import { DAY, toLocalInput } from '../lib/dates'
import { navigate } from '../lib/router'
import type { Instance, Player, Raid } from '../lib/types'
import { useAction } from '../lib/useAction'
import BossList from './BossList'
import DateTimeField from './DateTimeField'
import { Button, Dialog, ErrorText } from './ui'

type Props = {
  raid: Raid
  instance: Instance
  timezone: string
  me: Player
  onClose: () => void
}

/** Close an unfinished raid and create the next day, in one step. */
export default function ContinueDialog({ raid, instance, timezone, me, onClose }: Props) {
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
            const next = await api.continueRaid(raid.id, {
              starts_at: startsAt,
              bosses: kills,
              player_id: me.id,
            })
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
            disabled={false}
            onChange={setKills}
          />
        </div>
        <div>
          <p className="mb-2 text-soft">¿Cuándo seguís? Antes del reset del miércoles a las 05:00.</p>
          <DateTimeField label="Día" value={startsAt} onChange={setStartsAt} />
        </div>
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
