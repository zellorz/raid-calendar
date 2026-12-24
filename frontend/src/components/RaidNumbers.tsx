import { useState } from 'react'
import type { AppData } from '../lib/context'
import { formatDuration, formatFight } from '../lib/dates'
import { activeCharacters, allCharacters, parseText, unitOf, wipesText } from '../lib/roster'
import { formatNumber } from '../lib/sheet'
import type { Raid } from '../lib/types'
import { tooltipBox } from '../lib/useTooltip'
import BossPortrait from './BossPortrait'
import Stat from './Stat'
import { fieldClass } from './ui'

const columns =
  'grid grid-cols-[minmax(0,1fr)_2.5rem_3.25rem_2.25rem] items-center gap-x-2.5 @lg:gap-x-3 @lg:grid-cols-[minmax(0,1.4fr)_3.5rem_minmax(0,1fr)_4rem_3.5rem]'

/** A night in numbers: how each boss went for the group, and what one of the characters did. It
 * starts with yours. There is no list with everyone, because this is not a competition. */
export default function RaidNumbers({ raid, data }: { raid: Raid; data: AppData }) {
  const { me, players, instances } = data
  const instance = instances.get(raid.instance)!
  const characters = allCharacters(players)
  const present = [...new Set(raid.performances.map((entry) => entry.character_id))]
    .map((id) => characters.get(id))
    .filter((character) => character !== undefined)
    .sort((a, b) => a.name.localeCompare(b.name))
  const mine = activeCharacters(me).find((own) => present.some((other) => other.id === own.id))
  const [chosenId, setChosenId] = useState<number | null>(null)
  const id = chosenId ?? mine?.id
  const numbers = new Map(
    raid.performances
      .filter((entry) => entry.character_id === id)
      .map((entry) => [entry.boss, entry]),
  )
  const unit = unitOf([...numbers.values()][0]?.role ?? 'dps')

  const wipes = raid.boss_logs.reduce((total, log) => total + log.wipes, 0)
  const hasDeaths = raid.boss_logs.some((log) => log.deaths !== null)
  const hasSpeed = raid.boss_logs.some((log) => log.speed_percent !== null)
  // What was tried or killed today. The rest say nothing of this night
  const bosses = instance.bosses.filter(
    (boss) => raid.kills.includes(boss) || raid.boss_logs.some((log) => log.boss === boss),
  )
  if (bosses.length === 0) return null

  return (
    <div className="@container flex flex-col gap-4">
      {raid.boss_logs.length > 0 && (
        <dl className="flex flex-wrap gap-x-8 gap-y-2">
          {raid.log_seconds !== null && (
            <Stat label="Duración" value={formatDuration(raid.log_seconds * 1000)} />
          )}
          <Stat label="Wipes" value={wipes} />
          {raid.deaths !== null && <Stat label="Muertes, con los wipes" value={raid.deaths} />}
        </dl>
      )}
      <div>
        <div className={`${columns} pb-1.5 text-sm text-muted`} aria-hidden="true">
          <span>Boss</span>
          <span>Tiempo</span>
          <span className="hidden @lg:block">{hasSpeed && 'Más rápido que el'}</span>
          <span className="text-right">{hasDeaths && 'Muertes'}</span>
          <span className="text-right">{numbers.size > 0 && unit}</span>
        </div>
        <ul>
          {bosses.map((boss) => {
            const log = raid.boss_logs.find((entry) => entry.boss === boss)
            const link = raid.boss_links[boss]
            const isDead = raid.kills.includes(boss)
            const number = numbers.get(boss)
            const name = (
              <>
                <BossPortrait boss={boss} className="size-8 shrink-0 rounded-sm text-sm! @max-sm:hidden" />
                <span className="min-w-0 leading-tight">
                  <span className="block font-semibold group-hover:underline">{boss}</span>
                  {log && log.wipes > 0 && (
                    <span className="block text-sm text-soft">{wipesText(log.wipes)}</span>
                  )}
                </span>
              </>
            )
            return (
              <li key={boss} className={`${columns} min-h-12 border-t border-line py-1.5`}>
                {link ? (
                  <a
                    href={link}
                    target="_blank"
                    rel="noreferrer"
                    title={isDead ? 'Ver el kill en el log' : 'Ver el último intento en el log'}
                    className="group flex items-center gap-2.5"
                  >
                    {name}
                  </a>
                ) : (
                  <span className="flex items-center gap-2.5">{name}</span>
                )}
                {log?.kill_seconds != null ? (
                  <>
                    <span className="tabular-nums">{formatFight(log.kill_seconds)}</span>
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
                  </>
                ) : (
                  <span className="col-span-2 text-soft @lg:col-span-3">
                    {isDead
                      ? 'Muerto'
                      : log?.best_percent != null
                        ? `Al ${Math.ceil(log.best_percent)}\u00a0%`
                        : 'Vivo'}
                  </span>
                )}
                {log?.kill_seconds != null && (
                  <span
                    className={`text-right tabular-nums ${log.deaths ? 'text-danger' : 'text-muted'}`}
                  >
                    {log.deaths}
                  </span>
                )}
                {number ? (
                  // Pointing at it is enough, and with a finger or the keyboard it opens on focus
                  <button
                    type="button"
                    className="group relative cursor-default text-right font-semibold tabular-nums"
                  >
                    {formatNumber(Math.round(number.amount))}
                    <span
                      className={`${tooltipBox} right-0 bottom-full mb-1.5 hidden w-max font-normal group-hover:block group-focus:block`}
                    >
                      {parseText(number.percent)}
                    </span>
                  </button>
                ) : (
                  <span />
                )}
              </li>
            )
          })}
        </ul>
      </div>
      {present.length > 0 && (
        <label className="flex items-center gap-3">
          <span className="shrink-0 text-muted">Números de</span>
          <select
            className={fieldClass}
            value={id ?? ''}
            onChange={(event) => setChosenId(Number(event.target.value))}
          >
            {id === undefined && <option value="">Elige personaje</option>}
            {present.map((character) => (
              <option key={character.id} value={character.id}>
                {character.name}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  )
}
