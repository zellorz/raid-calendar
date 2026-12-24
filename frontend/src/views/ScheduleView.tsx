import { useCallback, useContext, useEffect, useState } from 'react'
import AvailabilityMap from '../components/AvailabilityMap'
import ScheduleEditor from '../components/ScheduleEditor'
import WeekHeader from '../components/WeekHeader'
import { ErrorText } from '../components/ui'
import { api } from '../lib/api'
import type { AppData } from '../lib/context'
import { activeCharacters } from '../lib/roster'
import { markedHours } from '../lib/schedule'
import { SheetsContext } from '../lib/sheetsContext'
import type { Schedule } from '../lib/types'

const panel = 'rounded bg-panel p-4 sm:p-6'
const heading = 'font-display text-3xl leading-none font-semibold'

/** When people could raid, to know which dates are worth proposing. */
export default function ScheduleView({ data }: { data: AppData }) {
  const { week, me, players } = data
  const sheets = useContext(SheetsContext)
  const [loaded, setLoaded] = useState<{ week: string; schedules: Schedule[] } | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      setLoaded({ week: week.week, schedules: await api.getSchedules(week.week) })
      setError(null)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Algo ha fallado')
    }
    // `week` is a new object every time App refreshes, and then this has to refresh too
  }, [week])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- state changes after the response
    void load()
  }, [load])

  // Someone with no characters is not coming to raids, so nobody waits for them
  const raiders = new Set(
    players.filter((player) => activeCharacters(player).length > 0).map((player) => player.id),
  )
  const schedules =
    loaded?.week === week.week
      ? loaded.schedules.filter(
          (row) => raiders.has(row.player_id) || row.player_id === me.id,
        )
      : null
  const mine = schedules?.find((row) => row.player_id === me.id)
  const missing = (schedules ?? [])
    .filter((row) => markedHours(row) === null)
    .map((row) => players.find((player) => player.id === row.player_id)?.name)

  return (
    <>
      <WeekHeader week={week} path="/horarios" hasPast={false} />
      <ErrorText>{error}</ErrorText>
      {schedules && (
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <section className={panel}>
            <h2 className={`${heading} flex items-center lg:min-h-11`}>Cuándo podemos</h2>
            <p className="mt-2 mb-4 text-soft lg:min-h-12">
              Toca una hora para ver quién.{' '}
              {schedules.length - missing.length} de {schedules.length} han puesto su horario.
              {missing.length > 0 && missing.length <= 8 && (
                <span className="text-muted"> Faltan: {missing.join(', ')}.</span>
              )}
            </p>
            <AvailabilityMap schedules={schedules} data={data} sheets={sheets.byId} />
          </section>
          {mine && (
            <section className={panel}>
              <ScheduleEditor
                key={week.week}
                schedule={mine}
                me={me}
                week={week.week}
                isCurrent={week.is_current}
                onChange={load}
              />
            </section>
          )}
        </div>
      )}
    </>
  )
}
