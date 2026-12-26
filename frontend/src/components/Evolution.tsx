import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { api } from '../lib/api'
import type { AppData } from '../lib/context'
import { formatWhen } from '../lib/dates'
import { INSTANCE_TEXT, unitOf } from '../lib/roster'
import { formatNumber } from '../lib/sheet'
import type { CharacterPerformance } from '../lib/types'
import { tooltipBox } from '../lib/useTooltip'
import BossPortrait from './BossPortrait'
import ParseText from './ParseText'
import { Link } from './ui'

const NIGHTS = 8 // the ones that fit

type Props = { characterId: number; color: string; data: AppData }

/** How the numbers of a character change from one raid to the next, always against itself. */
export default function Evolution({ characterId, color, data }: Props) {
  const [entries, setEntries] = useState<CharacterPerformance[]>([])
  const [isAsking, setIsAsking] = useState(true)

  useEffect(() => {
    let isCurrent = true
    async function load() {
      const saved = await api.getPerformances(characterId)
      if (isCurrent) setEntries(saved)
      // What we have is shown at once, and in the meantime we ask if there is something newer
      const latest = await api.refreshPerformances(characterId)
      if (isCurrent) setEntries(latest)
    }
    // Without them the rest of the page is still good, so an error only leaves this out
    load()
      .catch(() => undefined)
      .finally(() => isCurrent && setIsAsking(false))
    return () => {
      isCurrent = false
    }
  }, [characterId])

  // The browser looks for the place of a link before all this has arrived, so it is done here
  const section = useRef<HTMLElement>(null)
  const hasEntries = entries.length > 0
  useEffect(() => {
    if (window.location.hash === '#evolucion') section.current?.scrollIntoView()
  }, [hasEntries])
  return (
    <section ref={section} id="evolucion" className="scroll-mt-6 rounded bg-panel p-5 sm:p-6">
      <h2 className="font-display text-3xl leading-none font-semibold">Evolución</h2>
      <p className="mt-2 text-soft">
        {hasEntries
          ? 'Siempre comparado consigo mismo. Los puntos huecos son raids con otra gente.'
          : isAsking
            ? 'Buscando sus kills en Warcraft Logs…'
            : 'No hay kills suyos en logs públicos.'}
        {hasEntries && isAsking && <span className="text-muted"> Buscando si hay algo nuevo…</span>}
      </p>
      <div className="mt-5 grid items-start gap-x-10 gap-y-8 lg:grid-cols-2">
        {data.meta.instances.map((instance) => {
          const bosses = instance.bosses
            .map((boss) => entries.filter((entry) => entry.boss === boss))
            .filter((found) => found.length > 0)
          return (
            bosses.length > 0 && (
              <div key={instance.slug}>
                <h3
                  className={`mb-1 font-display text-2xl font-semibold ${INSTANCE_TEXT[instance.slug]}`}
                >
                  {instance.name}
                </h3>
                <ul className="divide-y divide-line">
                  {bosses.map((found) => (
                    <Boss
                      key={found[0].boss}
                      entries={found}
                      color={color}
                      timezone={data.meta.timezone}
                    />
                  ))}
                </ul>
              </div>
            )
          )
        })}
      </div>
    </section>
  )
}

type BossProps = { entries: CharacterPerformance[]; color: string; timezone: string }

function Boss({ entries, color, timezone }: BossProps) {
  const last = entries.at(-1)!
  // Healing and damage cannot be compared, so only the nights in the role of the last one count
  const same = entries.filter((entry) => entry.role === last.role)
  const nights = same.slice(-NIGHTS)
  const amounts = nights.map((entry) => entry.amount)
  const [low, high] = [Math.min(...amounts), Math.max(...amounts)]
  const points = nights.map((entry, index) => ({
    entry,
    x: nights.length === 1 ? 50 : (index / (nights.length - 1)) * 100,
    y: high === low ? 50 : 100 - ((entry.amount - low) / (high - low)) * 100,
  }))
  const before = same.at(-2)
  const change = before && before.amount > 0 ? Math.round((last.amount / before.amount - 1) * 100) : null
  // More healing usually means that people took more damage, so only for the damage dealers
  const isGoal = last.role === 'dps' || last.role === 'flex'
  const isRecord = isGoal && same.length > 1 && last.amount >= Math.max(...same.map((e) => e.amount))

  return (
    <li className="grid min-h-16 grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_3.5rem] items-center gap-x-3 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1.4fr)_4.5rem] sm:gap-x-5 py-2">
      <span className="flex items-center gap-2.5 leading-tight font-semibold">
        <BossPortrait boss={last.boss} className="size-8 shrink-0 rounded-sm text-sm! max-sm:hidden" />
        <span className="min-w-0">{last.boss}</span>
      </span>
      <span className="relative mx-2 block h-8">
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
          className="absolute inset-0 size-full overflow-visible"
        >
          <polyline
            points={points.map(({ x, y }) => `${x},${y}`).join(' ')}
            fill="none"
            stroke={color}
            strokeWidth="2"
            strokeOpacity=".6"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        {points.map(({ entry, x, y }) => (
          <Night
            key={entry.starts_at}
            entry={entry}
            className="group absolute flex size-6 -translate-1/2 items-center justify-center"
            style={{ left: `${x}%`, top: `${y}%` }}
          >
            <span
              className={`rounded-full transition-transform group-hover:scale-140 ${
                entry === last ? 'size-3' : entry.raid_id === null ? 'size-2.5' : 'size-2'
              }`}
              style={
                entry.raid_id === null
                  ? { border: `2px solid ${color}`, backgroundColor: 'var(--color-panel)' }
                  : { backgroundColor: color }
              }
            />
            <span
              className={`${tooltipBox} bottom-full mb-1 w-max text-center leading-tight not-group-hover:not-group-focus-visible:sr-only ${
                x < 30 ? 'left-0' : x > 70 ? 'right-0' : 'left-1/2 -translate-x-1/2'
              }`}
            >
              <span className="block font-semibold">
                {formatNumber(Math.round(entry.amount))} {unitOf(entry.role)}
              </span>
              <span className="block">
                <ParseText percent={entry.percent} />
              </span>
              <span className="block text-sm text-muted first-letter:uppercase">
                {formatWhen(entry.starts_at, timezone)}
              </span>
              {entry.raid_id === null && (
                <span className="block text-sm text-muted">Con otra gente</span>
              )}
            </span>
          </Night>
        ))}
      </span>
      <span className="text-right leading-tight tabular-nums">
        <strong className="block font-display text-xl leading-none font-semibold">
          {formatNumber(Math.round(last.amount))}
        </strong>
        {isRecord ? (
          <span className="text-sm font-semibold text-accent">Récord</span>
        ) : isGoal && change !== null ? (
          <span className="text-sm text-soft">
            {change > 0 ? '+' : ''}
            {change} %
          </span>
        ) : (
          <span className="text-sm text-soft">{unitOf(last.role)}</span>
        )}
      </span>
    </li>
  )
}

type NightProps = {
  entry: CharacterPerformance
  className: string
  style: CSSProperties
  children: ReactNode
}

/** A night with us opens its raid, and one with other people, its log. */
function Night({ entry, ...props }: NightProps) {
  if (entry.raid_id !== null) return <Link to={`/raid/${entry.raid_id}`} {...props} />
  return <a href={entry.url ?? undefined} target="_blank" rel="noreferrer" {...props} />
}
