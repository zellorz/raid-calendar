import { useContext, useState } from 'react'
import { api } from '../lib/api'
import type { AppData } from '../lib/context'
import { formatDate, formatTime, isOver, toLocalInput } from '../lib/dates'
import {
  ROLE_PLURAL,
  bestOptions,
  getRoster,
  hasOtherSave,
  needsAnswer,
  raidCharacters,
  raidTitle,
  wasReplaced,
} from '../lib/roster'
import { SheetsContext } from '../lib/sheetsContext'
import type { Character, Raid, Status } from '../lib/types'
import { useAction } from '../lib/useAction'
import AnswerButtons, { AnswerIcon } from './AnswerButtons'
import AnswersPopup from './AnswersPopup'
import CharacterFace from './CharacterFace'
import CharacterSelect from './CharacterSelect'
import ClassName from './ClassName'
import FinishButton from './FinishButton'
import PendingDot from './PendingDot'
import PeopleCount from './PeopleCount'
import RaidBand from './RaidBand'
import RoleIcon from './RoleIcon'
import SignupPanel from './SignupPanel'
import { ErrorText, Link } from './ui'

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
    <article className="@container flex flex-col gap-4 overflow-hidden rounded bg-panel p-5 sm:p-6">
      <RaidBand
        instance={next.instance}
        title={raidTitle(next, instance)}
      />
      {open.length > 0 && character && (
        <div className="flex flex-col gap-3">
          {characters.length > 2 ? (
            <CharacterSelect
              label="Con qué personaje vas"
              value={character.id}
              disabled={busy}
              onChange={choose}
              options={characters.map((c) => ({
                id: c.id,
                name: c.name,
                wowClass: c.wow_class,
                role: c.role,
                note: hasOtherSave(next, week.saves, c) ? 'Con save' : undefined,
              }))}
            />
          ) : characters.length === 2 ? (
            <div role="group" aria-label="Con qué personaje vas" className="-mx-3 flex flex-wrap gap-2">
              {characters.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={c.id === character.id}
                  disabled={busy}
                  onClick={() => choose(c.id)}
                  className={`flex min-w-0 grow basis-36 items-center gap-2.5 rounded border p-2 text-left leading-tight transition ${
                    c.id === character.id
                      ? 'border-ink bg-raised font-semibold'
                      : 'border-line opacity-55 hover:opacity-100'
                  }`}
                >
                  <CharacterFace characterId={c.id} wowClass={c.wow_class} className="size-9" />
                  <span className="min-w-0">
                    <ClassName name={c.name} wowClass={c.wow_class} hasLink={false} />
                    {hasOtherSave(next, week.saves, c) && (
                      <span className="block text-sm font-normal text-accent">Con save</span>
                    )}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <div className="flex items-center gap-3">
              <CharacterFace
                characterId={character.id}
                wowClass={character.wow_class}
                className="size-11"
              />
              <ClassName
                name={character.name}
                wowClass={character.wow_class}
                hasLink={false}
                className="font-semibold"
              />
            </div>
          )}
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
      <ul className="-mx-3 flex flex-col gap-2">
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
  const { me, players, instances, week, refresh } = data
  const { busy, error, run } = useAction()
  const sheets = useContext(SheetsContext)
  const roster = getRoster(raid, players)
  const over = isOver(raid.starts_at)
  const replaced = wasReplaced(raid, week)
  const mine = raid.signups.find((signup) => signup.player_id === me.id)
  const day = toLocalInput(raid.starts_at, timezone).slice(0, 10)
  const longDay = formatDate(day, { weekday: 'long', day: 'numeric' }).replace(',', '')

  const answer = (status: Status) =>
    void run(async () => {
      if (mine?.status === status) await api.deleteSignup(raid.id, me.id)
      else {
        // Someone who had changed their role for this date keeps it
        const role = mine?.character_id === character!.id ? (mine.role ?? undefined) : undefined
        await api.setSignup(raid.id, me.id, {
          status,
          ...(status !== 'no' && { character_id: character!.id, role }),
        })
      }
      await refresh()
    })

  return (
    <li
      className={`flex flex-wrap items-center gap-x-2 gap-y-2.5 rounded border px-3 py-2.5 @xs:gap-x-3 @md:gap-x-4 ${
        isBest ? 'border-accent/70 bg-accent/5' : 'border-line'
      } ${replaced ? 'opacity-50' : ''}`}
    >
      <AnswersPopup
        raid={raid}
        data={data}
        title={`el ${longDay}`}
        className="group -my-1.5 -ml-2 flex min-w-0 grow basis-0 items-center gap-x-2.5 rounded py-1.5 pr-1.5 pl-2 text-left leading-tight transition-colors hover:bg-raised @md:gap-x-4"
      >
        <span className="w-14 shrink-0 @xs:w-16 @md:w-20">
          <span className="block font-display text-xl leading-tight font-semibold capitalize">
            {formatDate(day, { weekday: 'short' })} {formatDate(day, { day: 'numeric' })}
          </span>
          <span className="flex items-center gap-2 text-soft">
            {formatTime(raid.starts_at, timezone)}
            {needsAnswer(raid, me, sheets.byId) && <PendingDot />}
          </span>
        </span>
        <span className="min-w-0 grow">
          <span className="flex items-center gap-x-2.5">
            <PeopleCount
              count={roster.count}
              size={instances.get(raid.instance)!.size}
              className={`font-display text-2xl leading-none font-bold ${isBest ? 'text-accent' : ''}`}
            />
            {roster.maybe.length > 0 && (
              <span className="flex items-center gap-1 text-soft @max-xs:hidden">
                <AnswerIcon status="maybe" className="size-3.5 text-accent" />
                <span className="sr-only">Quizá</span>
                {roster.maybe.length}
              </span>
            )}
          </span>
          {/* In a phone there is no room: it is in the popup */}
          <span className="mt-1.5 flex gap-x-3 text-soft @max-xs:hidden">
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
          </span>
        </span>
        <svg
          viewBox="0 0 24 24"
          aria-hidden="true"
          className="hidden size-4 shrink-0 text-muted group-hover:text-ink @md:block"
        >
          <path d="m5 9 7 7 7-7" fill="none" stroke="currentColor" strokeWidth="2.500" />
        </svg>
      </AnswersPopup>
      {replaced ? null : over ? (
        <Link to={`/raid/${raid.id}`} className="text-accent underline">
          ¿Se hizo? Añade el log
        </Link>
      ) : (
        character && (
          <AnswerButtons
            value={mine?.status}
            disabled={busy}
            about={`el ${longDay}`}
            onChoose={answer}
          />
        )
      )}
      {error && (
        <div className="w-full">
          <ErrorText>{error}</ErrorText>
        </div>
      )}
    </li>
  )
}
