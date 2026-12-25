import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import type { AppData } from '../lib/context'
import { ROLES, activeCharacters, allCharacters, unitOf } from '../lib/roster'
import { formatNumber } from '../lib/sheet'
import type { CharacterPerformance, Raid } from '../lib/types'
import BossRow from './BossRow'
import CharacterSelect, { type CharacterOption } from './CharacterSelect'
import ParseText from './ParseText'
import { Link } from './ui'

const columns = 'grid grid-cols-[minmax(0,1fr)_3.5rem_4.5rem] items-center gap-x-3'

/** What one of the characters did in each boss. It starts with yours. There is no list with
 * everyone, because this is not a competition. */
export default function Performances({ raid, data }: { raid: Raid; data: AppData }) {
  const { me, players, instances } = data
  const characters = allCharacters(players)
  const roles = new Map(raid.performances.map((entry) => [entry.character_id, entry.role]))
  const options = [...roles]
    .flatMap(([id, role]): CharacterOption[] => {
      const character = characters.get(id)
      return character ? [{ id, name: character.name, wowClass: character.wow_class, role }] : []
    })
    .sort(
      (a, b) => ROLES.indexOf(a.role!) - ROLES.indexOf(b.role!) || a.name.localeCompare(b.name),
    )
  const mine = activeCharacters(me).find((own) => roles.has(own.id))
  const [chosenId, setChosenId] = useState<number | null>(null)
  const id = chosenId ?? mine?.id
  const [history, setHistory] = useState<{ id: number; entries: CharacterPerformance[] } | null>(null)

  useEffect(() => {
    if (id === undefined) return
    let isCurrent = true
    // Only to compare with the time before, so an error just leaves that out
    api
      .getPerformances(id)
      .then((entries) => isCurrent && setHistory({ id, entries }))
      .catch(() => undefined)
    return () => {
      isCurrent = false
    }
  }, [id])

  const entries = raid.performances.filter((entry) => entry.character_id === id)
  const bosses = instances
    .get(raid.instance)!
    .bosses.flatMap((boss) => entries.find((entry) => entry.boss === boss) ?? [])

  /** The last time with the same role: healing and damage cannot be compared. */
  const before = (entry: (typeof entries)[number]) =>
    history?.id === id
      ? history?.entries.findLast(
          (other) =>
            other.boss === entry.boss &&
            other.role === entry.role &&
            Date.parse(other.starts_at) < Date.parse(raid.starts_at),
        )
      : undefined

  return (
    <div className="@container flex flex-col gap-4">
      <CharacterSelect
        label="Personaje"
        options={options}
        value={id}
        hasRoles
        onChange={setChosenId}
      />
      {bosses.length > 0 && (
        <div>
          <div className={`${columns} pb-1.5 text-sm text-muted`} aria-hidden="true">
            <span>Boss</span>
            <span className="text-right">Parse</span>
            <span className="text-right">{unitOf(bosses[0].role)}</span>
          </div>
          <ul>
            {bosses.map((entry) => (
              <li key={entry.boss} className={`${columns} min-h-12 border-t border-line py-1.5`}>
                <BossRow raid={raid} boss={entry.boss} />
                <span className="text-right tabular-nums">
                  <ParseText percent={entry.percent} isShort />
                </span>
                <span className="text-right leading-tight tabular-nums">
                  <strong className="font-semibold">{formatNumber(Math.round(entry.amount))}</strong>
                  {/* More healing usually means that people took more damage: it is no goal */}
                  {entry.role !== 'healer' && (
                    <Change now={entry.amount} before={before(entry)?.amount} />
                  )}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {id !== undefined && (
        <Link to={`/personajes/${id}`} className="self-start text-accent underline">
          Ver su evolución
        </Link>
      )}
    </div>
  )
}

function Change({ now, before }: { now: number; before: number | undefined }) {
  if (!before) return null
  const change = Math.round((now / before - 1) * 100)
  return (
    <span className="block text-sm text-soft" title="Respecto a la vez anterior">
      {change > 0 ? '+' : ''}
      {change}&nbsp;%
    </span>
  )
}
