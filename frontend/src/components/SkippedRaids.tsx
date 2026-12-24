import { api } from '../lib/api'
import type { AppData } from '../lib/context'
import { formatWhen, isOver } from '../lib/dates'
import { raidTitle } from '../lib/roster'
import type { Raid } from '../lib/types'
import { useAction } from '../lib/useAction'
import { Button, ErrorText, Link } from './ui'

/** For the admin: the dates that did not go ahead, which nobody else sees. */
export default function SkippedRaids({ raids, data }: { raids: Raid[]; data: AppData }) {
  const { meta, instances, refresh } = data
  const { busy, error, run } = useAction()

  return (
    <section className="rounded bg-panel p-5 sm:p-6">
      <h2 className="font-display text-3xl leading-none font-semibold">Fechas que no salieron</h2>
      <p className="mt-2 text-soft">Solo las ves tú.</p>
      <ul className="mt-3 divide-y divide-line">
        {raids.map((raid) => (
          <li key={raid.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2">
            <Link to={`/raid/${raid.id}`} className="font-semibold hover:underline">
              {raidTitle(raid, instances.get(raid.instance)!)}
            </Link>
            <span className="grow text-soft first-letter:uppercase">
              {formatWhen(raid.starts_at, meta.timezone)}
            </span>
            {raid.is_retired && !isOver(raid.starts_at) && (
              <Button
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await api.restoreRaid(raid.id)
                    await refresh()
                  })
                }
              >
                Recuperar
              </Button>
            )}
          </li>
        ))}
      </ul>
      <ErrorText>{error}</ErrorText>
    </section>
  )
}
