import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import type { AppData } from '../lib/context'
import { formatDuration, formatFight } from '../lib/dates'
import { wipesText } from '../lib/roster'
import type { Raid } from '../lib/types'
import BossRow from './BossRow'
import Stat from './Stat'

const columns =
  'grid grid-cols-[minmax(0,1fr)_3.5rem_3.5rem] items-center gap-x-3 @lg:grid-cols-[minmax(0,1.4fr)_4.5rem_minmax(0,1fr)_4rem]'

/** A night in numbers for the group: how each boss went, and if it was our best time. */
export default function RaidNumbers({ raid, data }: { raid: Raid; data: AppData }) {
  const instance = data.instances.get(raid.instance)!
  const [records, setRecords] = useState<Record<string, number>>({})

  useEffect(() => {
    let isCurrent = true
    // Without them the rest is still good, so an error only leaves this out
    api
      .getRecords(raid.id)
      .then((found) => isCurrent && setRecords(found))
      .catch(() => undefined)
    return () => {
      isCurrent = false
    }
  }, [raid.id])

  const wipes = raid.boss_logs.reduce((total, log) => total + log.wipes, 0)
  const hasDeaths = raid.boss_logs.some((log) => log.deaths !== null)
  const hasSpeed = raid.boss_logs.some((log) => log.speed_percent !== null)
  // What was tried or killed today. The rest say nothing of this night
  const bosses = instance.bosses.filter(
    (boss) => raid.kills.includes(boss) || raid.boss_logs.some((log) => log.boss === boss),
  )

  return (
    <div className="@container flex flex-col gap-4">
      <dl className="flex flex-wrap gap-x-8 gap-y-2">
        {raid.log_seconds !== null && (
          <Stat label="Duración" value={formatDuration(raid.log_seconds * 1000)} />
        )}
        <Stat label="Wipes" value={wipes} />
        {raid.deaths !== null && <Stat label="Muertes" value={raid.deaths} />}
      </dl>
      <div>
        <div className={`${columns} pb-1.5 text-sm text-muted`} aria-hidden="true">
          <span>Boss</span>
          <span>Tiempo</span>
          <span className="hidden @lg:block">{hasSpeed && 'Más rápido que el'}</span>
          <span className="text-right">{hasDeaths && 'Muertes'}</span>
        </div>
        <ul>
          {bosses.map((boss) => {
            const log = raid.boss_logs.find((entry) => entry.boss === boss)
            const isDead = raid.kills.includes(boss)
            return (
              <li key={boss} className={`${columns} min-h-12 border-t border-line py-1.5`}>
                <BossRow raid={raid} boss={boss} note={log && log.wipes > 0 && wipesText(log.wipes)} />
                {log?.kill_seconds != null ? (
                  <span className="leading-tight tabular-nums">
                    {formatFight(log.kill_seconds)}
                    <Record seconds={log.kill_seconds} before={records[boss]} />
                  </span>
                ) : (
                  <span className="text-soft @lg:col-span-2">
                    {isDead
                      ? 'Muerto'
                      : log?.best_percent != null
                        ? `Al ${Math.ceil(log.best_percent)}\u00a0%`
                        : 'Vivo'}
                  </span>
                )}
                {log?.kill_seconds != null && (
                  <span className="hidden items-center gap-2.5 @lg:flex">
                    {log.speed_percent !== null && (
                      <>
                        <span className="h-2 grow rounded-xs bg-raised">
                          <span
                            className="block h-full rounded-xs bg-edge"
                            style={{ width: `${log.speed_percent}%` }}
                          />
                        </span>
                        <span className="w-10 text-right tabular-nums">
                          {Math.floor(log.speed_percent)}&nbsp;%
                        </span>
                      </>
                    )}
                  </span>
                )}
                <span
                  className={`text-right tabular-nums ${log?.deaths ? 'text-danger' : 'text-muted'}`}
                >
                  {log?.deaths}
                </span>
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}

/** Against the best time of the group until that day. The first kill of a boss has none. */
function Record({ seconds, before }: { seconds: number; before: number | undefined }) {
  if (before === undefined) return null
  if (seconds < before) return <span className="block text-sm font-semibold text-accent">Récord</span>
  return (
    <span className="block text-sm text-soft" title="Más que nuestro mejor tiempo">
      +{formatFight(seconds - before)}
    </span>
  )
}
