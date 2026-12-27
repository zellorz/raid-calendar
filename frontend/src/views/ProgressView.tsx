import { useEffect, useState } from 'react'
import BossBar from '../components/BossBar'
import BossPortrait from '../components/BossPortrait'
import { ErrorText, Link } from '../components/ui'
import { bossSlug } from '../data/bosses'
import { api } from '../lib/api'
import type { AppData } from '../lib/context'
import { formatDate, formatFight, toLocalInput } from '../lib/dates'
import { INSTANCE_TEXT } from '../lib/roster'
import type { InstanceProgress } from '../lib/types'

const isDead = (entry: InstanceProgress['bosses'][number]) => entry.kills > 0 || entry.by_ourselves

/** First kill of every boss, how many times it has died and the best time. */
export default function ProgressView({ data }: { data: AppData }) {
  const { meta, instances } = data
  const [progress, setProgress] = useState<InstanceProgress[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api.getProgress().then(setProgress, (caught: Error) => setError(caught.message))
  }, [])

  const day = (moment: string) =>
    formatDate(toLocalInput(moment, meta.timezone).slice(0, 10), {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    })

  return (
    <>
      <h1 className="font-display text-4xl leading-none font-bold sm:text-5xl">Progreso</h1>
      <ErrorText>{error}</ErrorText>
      {!progress && !error && <p className="text-muted">Cargando…</p>}
      {/* Hyjal is the longest: Onyxia goes under Barrow, next to it */}
      <div className="grid items-start gap-6 lg:grid-cols-2 lg:grid-rows-[auto_1fr]">
        {progress?.map(({ instance, bosses }) => (
          <section
            key={instance}
            className={`rounded bg-panel p-5 sm:p-6 ${instance === 'hyjal_summit' ? 'lg:row-span-2' : ''}`}
          >
            <h2
              className={`font-display text-3xl leading-none font-semibold ${INSTANCE_TEXT[instance]}`}
            >
              {instances.get(instance)?.name}
            </h2>
            <div className="mt-3 mb-4">
              <BossBar
                instance={instance}
                dead={bosses.filter(isDead).length}
                total={bosses.length}
                isLarge
                isTotal
              />
            </div>
            <ul>
              {bosses.map((entry) => (
                <li
                  key={entry.boss}
                  className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 border-b border-line py-2 last:border-b-0"
                >
                  <Link
                    to={`/boss/${bossSlug(entry.boss)}`}
                    className={`group flex items-center gap-3 hover:underline ${isDead(entry) ? 'font-semibold' : 'text-soft'}`}
                  >
                    <BossPortrait
                      boss={entry.boss}
                      className={`size-10 rounded border border-edge text-base! ${isDead(entry) ? '' : 'grayscale'}`}
                    />
                    {entry.boss}
                  </Link>
                  {entry.first_killed_at ? (
                    <span className="text-soft">
                      <Link
                        to={`/raid/${entry.first_raid_id}`}
                        className="text-accent underline"
                      >
                        {day(entry.first_killed_at)}
                      </Link>
                      {entry.kills > 1 && `, ${entry.kills} veces`}
                      {entry.best_seconds !== null && `, récord ${formatFight(entry.best_seconds)}`}
                    </span>
                  ) : entry.by_ourselves ? (
                    <span className="text-soft">Por nuestra cuenta</span>
                  ) : (
                    <span className="text-muted">Pendiente</span>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  )
}
