import type { AppData } from '../lib/context'
import { formatDuration, formatFight, formatWhen } from '../lib/dates'
import { INSTANCE_TEXT, deadBosses, fastestKill, getRoster, groupLabel, raidTitle } from '../lib/roster'
import type { Raid } from '../lib/types'
import BossBar from './BossBar'
import BossPortrait from './BossPortrait'
import GroupPhoto from './GroupPhoto'
import MemberGroup from './MemberGroup'
import RoleIcon from './RoleIcon'
import Stat from './Stat'
import { Link } from './ui'

/** A raid that has been done, finished or not: who came and how the night went for the group. What
 * each one did is inside. */
export default function DoneCard({ raid, data }: { raid: Raid; data: AppData }) {
  const { meta, players, instances } = data
  const instance = instances.get(raid.instance)!
  const wipes = raid.boss_logs.reduce((total, log) => total + log.wipes, 0)
  const best = fastestKill(raid)
  const groups = getRoster(raid, players).groups.filter((group) => group.members.length > 0)

  return (
    <article className="group/card relative flex flex-col overflow-hidden rounded bg-panel transition-colors hover:bg-raised">
      <GroupPhoto raid={raid} players={players} isCard />
      <div className="flex grow flex-col gap-4 p-5 sm:p-6">
        <header>
          <h3
            className={`font-display text-3xl leading-none font-semibold ${INSTANCE_TEXT[raid.instance]}`}
          >
            {/* The whole card opens the raid */}
            <Link
              to={`/raid/${raid.id}`}
              className="group-hover/card:underline after:absolute after:inset-0"
            >
              {raidTitle(raid, instance)}
            </Link>
          </h3>
          <p className="mt-1.5 text-soft first-letter:uppercase">
            {formatWhen(raid.starts_at, meta.timezone)}
          </p>
        </header>
        {raid.log_seconds !== null && (
          <dl className="flex flex-wrap gap-x-8 gap-y-3">
            <Stat label="Duración" value={formatDuration(raid.log_seconds * 1000)} />
            <Stat label="Wipes" value={wipes} />
            {raid.deaths !== null && <Stat label="Muertes" value={raid.deaths} />}
          </dl>
        )}
        <BossBar
          instance={raid.instance}
          dead={deadBosses(raid).size}
          total={instance.bosses.length}
          isLarge
        />
        {groups.length > 0 && (
          <div className="flex flex-col divide-y divide-line border-t border-line pt-2">
            {groups.map((group) => (
              <MemberGroup
                key={group.role}
                icon={group.role && <RoleIcon role={group.role} className="size-4" />}
                label={groupLabel(group.role)}
                members={group.members}
              />
            ))}
          </div>
        )}
        <footer className="mt-auto flex flex-wrap items-end justify-between gap-4 border-t border-line pt-4">
          {best && (
            <div className="flex items-center gap-3.5">
              <BossPortrait boss={best.boss} className="size-12 shrink-0 rounded-sm" />
              <p className="leading-snug">
                <span className="block text-sm text-muted">Mejor kill de la noche</span>
                <strong className="font-semibold">{best.boss}</strong> en{' '}
                {formatFight(best.kill_seconds!)}
                <span className="block text-soft">
                  Más rápido que el {Math.floor(best.speed_percent!)}&nbsp;% de los grupos
                </span>
              </p>
            </div>
          )}
          {/* Over the link of the card */}
          <div className="relative ml-auto flex flex-wrap justify-end gap-2">
            {raid.log_urls.map((url, index) => (
              <a
                key={url}
                href={url}
                target="_blank"
                rel="noreferrer"
                className="flex min-h-11 items-center gap-2 rounded border border-edge bg-panel px-4 transition-colors hover:bg-ground"
              >
                <img
                  src="/logos/warcraftlogs.png"
                  alt=""
                  className="size-5 object-cover object-left"
                />
                Log{raid.log_urls.length > 1 && ` ${index + 1}`}
              </a>
            ))}
          </div>
          {raid.log_urls.length === 0 && meta.can_read_logs && (
            <p className="text-accent">Falta añadir el log</p>
          )}
        </footer>
      </div>
    </article>
  )
}
