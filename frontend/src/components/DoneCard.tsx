import type { ReactNode } from 'react'
import type { AppData } from '../lib/context'
import { formatDuration, formatWhen } from '../lib/dates'
import { INSTANCE_TEXT, deadBosses, getRoster, raidTitle, wipesText } from '../lib/roster'
import { itemUrl } from '../lib/sheet'
import type { Raid } from '../lib/types'
import BossGrid from './BossGrid'
import ClassName from './ClassName'
import { Link } from './ui'

/** A raid that has been done, finished or not: what happened, at hand and without its landscape, to
 * tell it apart from the ones to vote for. */
export default function DoneCard({ raid, data }: { raid: Raid; data: AppData }) {
  const { meta, players, instances } = data
  const instance = instances.get(raid.instance)!
  const roster = getRoster(raid, players)
  const members = roster.groups.flatMap((group) => group.members)
  const wipes = raid.boss_logs.reduce((total, log) => total + log.wipes, 0)

  return (
    <article className="flex flex-col gap-4 rounded border border-edge p-5 sm:p-6">
      <header className="flex items-start justify-between gap-4">
        <div>
          <h3
            className={`font-display text-2xl leading-none font-semibold ${INSTANCE_TEXT[raid.instance]}`}
          >
            <Link to={`/raid/${raid.id}`} className="hover:underline">
              {raidTitle(raid, instance)}
            </Link>
          </h3>
          <p className="mt-1.5 text-soft first-letter:uppercase">
            {formatWhen(raid.starts_at, meta.timezone)}
          </p>
          {raid.log_seconds !== null && (
            <p className="text-soft">
              {formatDuration(raid.log_seconds * 1000)}, {wipesText(wipes)}
            </p>
          )}
        </div>
        <p className="text-right font-display text-2xl leading-none font-semibold whitespace-nowrap">
          {deadBosses(raid).size}/{instance.bosses.length} bosses
        </p>
      </header>

      <div className="flex flex-col divide-y divide-line border-y border-line">
        <Fold title="Bosses">
          <BossGrid
            instance={instance}
            kills={raid.kills}
            earlier={raid.earlier_kills}
            logs={raid.boss_logs}
            links={raid.boss_links}
          />
        </Fold>
        <Fold title="Quién vino" count={members.length}>
          <p className="flex flex-wrap gap-x-4 gap-y-1">
            {members.map((member) => (
              <ClassName
                key={member.key}
                name={member.name}
                wowClass={member.wowClass}
                characterId={member.characterId}
              />
            ))}
          </p>
        </Fold>
        {raid.loot.length > 0 && (
          <Fold title="Loot" count={raid.loot.length}>
            <ul className="flex flex-col gap-1">
              {raid.loot.map((item) => (
                <li key={item.id} className="flex justify-between gap-4">
                  <a
                    href={itemUrl(item.item_id)}
                    target="_blank"
                    rel="noreferrer"
                    className="wrap-anywhere underline decoration-edge underline-offset-3 hover:decoration-ink"
                  >
                    {item.item_name}
                  </a>
                  <span className="text-right wrap-anywhere text-soft">
                    {item.awarded_to ?? 'Desencantado'}
                  </span>
                </li>
              ))}
            </ul>
          </Fold>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        <Link to={`/raid/${raid.id}`} className={action}>
          Ver la raid
        </Link>
        {raid.log_urls.map((url, index) => (
          <a key={url} href={url} target="_blank" rel="noreferrer" className={action}>
            <img src="/logos/warcraftlogs.png" alt="" className="size-5 object-cover object-left" />
            Log{raid.log_urls.length > 1 && ` ${index + 1}`}
          </a>
        ))}
        {raid.log_urls.length === 0 && meta.can_read_logs && (
          <Link to={`/raid/${raid.id}`} className={action}>
            Añadir el log
          </Link>
        )}
      </div>
    </article>
  )
}

const action =
  'flex min-h-11 items-center gap-2 rounded border border-edge px-4 transition-colors hover:bg-raised'

function Fold({ title, count, children }: { title: string; count?: number; children: ReactNode }) {
  return (
    <details>
      <summary className="min-h-11 cursor-pointer py-2.5 hover:text-accent">
        {title} {count !== undefined && <span className="text-muted">{count}</span>}
      </summary>
      <div className="pt-1 pb-4">{children}</div>
    </details>
  )
}
