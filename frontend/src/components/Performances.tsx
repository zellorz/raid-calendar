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
  // By character. The ones already seen are kept, so going back to them changes nothing on the way
  const [histories, setHistories] = useState<Record<number, CharacterPerformance[]>>({})

  useEffect(() => {
    if (id === undefined) return
    let isCurrent = true
    // Only to compare with the time before, so an error just leaves that out
    api
      .getPerformances(id)
      .then((entries) => isCurrent && setHistories((all) => ({ ...all, [id]: entries })))
      .catch(() => undefined)
    return () => {
      isCurrent = false
    }
  }, [id])

  const entries = raid.performances.filter((entry) => entry.character_id === id)
  // The same rows for everyone, also the ones of a boss where this one was not
  const bosses = instances
    .get(raid.instance)!
    .bosses.filter((boss) => raid.performances.some((entry) => entry.boss === boss))

  /** The last time with the same role: healing and damage cannot be compared. */
  const before = (entry: (typeof entries)[number]) =>
    histories[entry.character_id]?.findLast(
      (other) =>
        other.boss === entry.boss &&
        other.role === entry.role &&
        Date.parse(other.starts_at) < Date.parse(raid.starts_at),
    )

  return (
    <div className="@container flex flex-col gap-4">
      <CharacterSelect
        label="Personaje"
        options={options}
        value={id}
        hasRoles
        onChange={setChosenId}
      />
      <div>
        <div className={`${columns} pb-1.5 text-sm text-muted`} aria-hidden="true">
          <span>Boss</span>
          <span className="text-right">Parse</span>
          <span className="text-right">{unitOf(entries[0]?.role ?? 'dps')}</span>
        </div>
        <ul>
          {bosses.map((boss) => {
            const entry = entries.find((other) => other.boss === boss)
            return (
              // Always as high, with or without a comparison, so nothing jumps between characters
              <li key={boss} className={`${columns} h-14 border-t border-line`}>
                <BossRow raid={raid} boss={boss} />
                {entry ? (
                  <>
                    <span className="text-right tabular-nums">
                      <ParseText percent={entry.percent} isShort />
                    </span>
                    <span className="text-right leading-tight tabular-nums">
                      <strong className="block font-semibold">
                        {formatNumber(Math.round(entry.amount))}
                      </strong>
                      {/* More healing usually means that people took more damage: it is no goal */}
                      {entry.role !== 'healer' && (
                        <Change now={entry.amount} before={before(entry)?.amount} />
                      )}
                    </span>
                  </>
                ) : (
                  <span className="col-span-2 text-right text-muted">–</span>
                )}
              </li>
            )
          })}
        </ul>
      </div>
      {id !== undefined && (
        <Link to={`/personajes/${id}#evolucion`} className="self-start text-accent underline">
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
