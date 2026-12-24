import { useContext, useState } from 'react'
import { api } from '../lib/api'
import type { AppData } from '../lib/context'
import { formatDate, formatTime, isOver, toLocalInput } from '../lib/dates'
import {
  ROLE_PLURAL,
  bestOptions,
  deadBosses,
  getRoster,
  hasOtherSave,
  raidCharacters,
  raidTitle,
  type Member,
} from '../lib/roster'
import { SheetsContext } from '../lib/sheetsContext'
import type { Character, Raid, Status } from '../lib/types'
import { useAction } from '../lib/useAction'
import CharacterFace from './CharacterFace'
import ClassName from './ClassName'
import FinishButton from './FinishButton'
import RaidBand from './RaidBand'
import RoleIcon from './RoleIcon'
import SignupPanel from './SignupPanel'
import { Button, ErrorText, Link, fieldClass } from './ui'

type Props = { raids: Raid[]; data: AppData }

/** The dates of one raid that nobody has done yet, together, to mark at once all that suit you. */
export default function OptionsCard({ raids, data }: Props) {
  const { meta, me, week, instances, refresh } = data
  const sheets = useContext(SheetsContext)
  const characters = raidCharacters(me, sheets.byId)
  const open = raids.filter((raid) => !isOver(raid.starts_at))
  const next = open[0] ?? raids[0]
  const instance = instances.get(next.instance)!
  const best = bestOptions(raids, data.players)
  const [chosenId, setChosenId] = useState<number | null>(null)
  const { busy, error, run } = useAction()

  const signups = open.flatMap((raid) =>
    raid.signups.filter((s) => s.player_id === me.id && s.status !== 'no').map((s) => ({ raid, ...s })),
  )
  // The one chosen here, the one of an earlier answer, or the first one without a save
  const character =
    characters.find((c) => c.id === (chosenId ?? signups[0]?.character_id)) ??
    characters.find((c) => !hasOtherSave(next, week.saves, c)) ??
    characters[0]

  function choose(id: number) {
    setChosenId(id)
    // The answers already given change too, so they don't end up with different characters
    void run(async () => {
      for (const { raid, status } of signups) {
        await api.setSignup(raid.id, me.id, { status, character_id: id })
      }
      if (signups.length > 0) await refresh()
    })
  }

  return (
    <article className="flex flex-col gap-4 overflow-hidden rounded bg-panel p-5 sm:p-6">
      <RaidBand
        instance={next.instance}
        title={raidTitle(next, instance)}
        aside={
          next.earlier_kills.length > 0
            ? `${deadBosses(next).size}/${instance.bosses.length} bosses`
            : `${raids.length} fechas`
        }
      />
      {open.length > 0 && character && (
        <div className="flex flex-col gap-3">
          <p className="text-soft">Marca todas las fechas que te vayan bien.</p>
          <div className="flex items-center gap-3">
            <CharacterFace
              characterId={character.id}
              wowClass={character.wow_class}
              className="size-11"
            />
            {characters.length > 1 ? (
              <select
                aria-label="Con qué personaje vas"
                className={fieldClass}
                value={character.id}
                disabled={busy}
                onChange={(event) => choose(Number(event.target.value))}
              >
                {characters.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {hasOtherSave(next, week.saves, c) ? ' (con save)' : ''}
                  </option>
                ))}
              </select>
            ) : (
              <ClassName
                name={character.name}
                wowClass={character.wow_class}
                hasLink={false}
                className="font-semibold"
              />
            )}
          </div>
          {hasOtherSave(next, week.saves, character) && (
            <p className="text-accent">{character.name} ya tiene save de otra raid esta semana.</p>
          )}
          <ErrorText>{error}</ErrorText>
        </div>
      )}
      {open.length > 0 && !character && (
        // It explains what is missing
        <SignupPanel raid={next} me={me} saves={week.saves} onChange={refresh} />
      )}
      <ul className="flex flex-col divide-y divide-line border-t border-line">
        {raids.map((raid) => (
          <OptionRow
            key={raid.id}
            raid={raid}
            data={data}
            character={character}
            isBest={best.has(raid.id)}
            timezone={meta.timezone}
          />
        ))}
      </ul>
      {meta.is_admin && next.part > 1 && open.length > 0 && (
        <FinishButton raid={next} refresh={refresh} />
      )}
    </article>
  )
}

type RowProps = {
  raid: Raid
  data: AppData
  character: Character | undefined
  isBest: boolean
  timezone: string
}

function OptionRow({ raid, data, character, isBest, timezone }: RowProps) {
  const { me, players, instances, refresh } = data
  const { busy, error, run } = useAction()
  const roster = getRoster(raid, players)
  const over = isOver(raid.starts_at)
  const mine = raid.signups.find((signup) => signup.player_id === me.id)
  const day = toLocalInput(raid.starts_at, timezone).slice(0, 10)
  const longDay = formatDate(day, { weekday: 'long', day: 'numeric' }).replace(',', '')

  const answer = (status: Status) =>
    void run(async () => {
      if (mine?.status === status) await api.deleteSignup(raid.id, me.id)
      else {
        // Someone who had changed their role for this date keeps it
        const role = mine?.character_id === character!.id ? (mine.role ?? undefined) : undefined
        await api.setSignup(raid.id, me.id, { status, character_id: character!.id, role })
      }
      await refresh()
    })

  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2.5 py-3.5 last:pb-0">
      <Link to={`/raid/${raid.id}`} className="group w-20 shrink-0 leading-tight">
        <span className="block font-display text-xl leading-tight font-semibold capitalize group-hover:underline">
          {formatDate(day, { weekday: 'short' })} {formatDate(day, { day: 'numeric' })}
        </span>
        <span className="text-soft">{formatTime(raid.starts_at, timezone)}</span>
      </Link>
      <div className="min-w-36 grow basis-0 leading-tight">
        <p className="flex flex-wrap items-baseline gap-x-2">
          <strong className={`font-display text-2xl leading-none ${isBest ? 'text-accent' : ''}`}>
            {roster.count} de {instances.get(raid.instance)!.size}
          </strong>
          {roster.maybe.length > 0 && <span className="text-soft">+{roster.maybe.length} quizá</span>}
          {isBest && <span className="font-semibold text-accent">Va ganando</span>}
        </p>
        <p className="mt-1.5 flex gap-x-3.5 text-soft">
          {roster.groups.map(
            (group) =>
              group.role && (
                <span key={group.role} className="flex items-center gap-1">
                  <RoleIcon role={group.role} className="size-3.5" />
                  <span className="sr-only">{ROLE_PLURAL[group.role]}</span>
                  {group.members.length}
                </span>
              ),
          )}
        </p>
      </div>
      {over ? (
        <Link to={`/raid/${raid.id}`} className="text-accent underline">
          ¿Se hizo? Añade el log
        </Link>
      ) : (
        character && (
          <div className="flex gap-2 max-sm:w-full max-sm:*:grow">
            {(['yes', 'maybe'] as const).map((status) => (
              <Button
                key={status}
                variant={mine?.status === status ? 'selected' : 'secondary'}
                aria-pressed={mine?.status === status}
                aria-label={`${status === 'yes' ? 'Voy' : 'Quizá'} el ${longDay}`}
                disabled={busy}
                onClick={() => answer(status)}
              >
                {status === 'yes' ? 'Voy' : 'Quizá'}
              </Button>
            ))}
          </div>
        )
      )}
      {roster.count + roster.maybe.length > 0 && (
        <details className="w-full">
          <summary className="w-fit cursor-pointer text-soft hover:text-ink">Quién va</summary>
          <div className="mt-2 flex flex-col gap-1">
            <Names members={roster.groups.flatMap((group) => group.members)} />
            {roster.maybe.length > 0 && <Names label="Quizá:" members={roster.maybe} />}
          </div>
        </details>
      )}
      {error && (
        <div className="w-full">
          <ErrorText>{error}</ErrorText>
        </div>
      )}
    </li>
  )
}

function Names({ label, members }: { label?: string; members: Member[] }) {
  if (members.length === 0) return null
  return (
    <p className="flex flex-wrap gap-x-4 gap-y-1">
      {label && <span className="text-muted">{label}</span>}
      {members.map((member) => (
        <ClassName
          key={member.key}
          name={member.name}
          wowClass={member.wowClass}
          characterId={member.characterId}
        />
      ))}
    </p>
  )
}
