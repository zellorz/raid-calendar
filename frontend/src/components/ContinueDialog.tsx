import { useState } from 'react'
import { api } from '../lib/api'
import { addDays, dayIndex, toDateTimes, type Dates } from '../lib/dates'
import { navigate } from '../lib/router'
import type { Instance, Player, Raid } from '../lib/types'
import { useAction } from '../lib/useAction'
import BossList from './BossList'
import DatesField from './DatesField'
import { Button, Dialog, ErrorText } from './ui'

type Props = {
  raid: Raid
  instance: Instance
  weekStart: string
  me: Player
  onClose: () => void
}

/** Close an unfinished raid and propose one or several dates to go on, in one step. */
export default function ContinueDialog({ raid, instance, weekStart, me, onClose }: Props) {
  const [kills, setKills] = useState(raid.kills)
  const [dates, setDates] = useState<Dates>({})
  const { busy, error, run } = useAction()
  const count = Object.keys(dates).length
  const hasLog = raid.log_urls.length > 0
  // Neither before the raid nor in a day that has passed
  const [firstDay] = useState(() => {
    const today = dayIndex(new Date().toISOString(), weekStart)
    return addDays(raid.week, Math.max(dayIndex(raid.starts_at, weekStart) + 1, today))
  })

  return (
    <Dialog title="Seguir otro día" onClose={onClose}>
      <form
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault()
          void run(async () => {
            await api.continueRaid(raid.id, {
              dates: toDateTimes(dates),
              bosses: kills,
              player_id: me.id,
            })
            navigate(`/?semana=${raid.week}`)
          })
        }}
      >
        <DatesField week={raid.week} from={firstDay} value={dates} onChange={setDates} />
        {hasLog ? (
          <p className="text-soft">
            Seguís con {new Set([...raid.earlier_kills, ...raid.kills]).size} de{' '}
            {instance.bosses.length} bosses muertos, según el log.
          </p>
        ) : (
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
        )}
        <ErrorText>{error}</ErrorText>
        <div className="flex gap-2">
          <Button type="submit" variant="primary" disabled={busy || count === 0}>
            {count > 1 ? `Crear ${count} fechas` : 'Crear la fecha'}
          </Button>
          <Button onClick={onClose}>Cancelar</Button>
        </div>
      </form>
    </Dialog>
  )
}
