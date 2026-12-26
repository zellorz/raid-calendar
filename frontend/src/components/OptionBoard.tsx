import { useContext, useState } from 'react'
import { api } from '../lib/api'
import type { AppData } from '../lib/context'
import { formatDate, formatTime, isOver, toLocalInput } from '../lib/dates'
import {
  INSTANCE_TEXT,
  activeCharacters,
  bestOptions,
  getRoster,
  hasOtherSave,
  needsAnswer,
  raidCharacters,
  raidLook,
  wasDone,
} from '../lib/roster'
import { SheetsContext } from '../lib/sheetsContext'
import type { Character, Raid, Status } from '../lib/types'
import { useAction } from '../lib/useAction'
import AnswerButtons from './AnswerButtons'
import AnswersPopup from './AnswersPopup'
import CharacterFace from './CharacterFace'
import CharacterSelect from './CharacterSelect'
import DayGrid from './DayGrid'
import PendingDot from './PendingDot'
import PeopleCount from './PeopleCount'
import { ErrorText, Link } from './ui'

/** The dates to vote for, day by day, each one with its answer. Among the ones of the same raid, the
 * one with more people is the only solid one. */
export default function OptionBoard({ data }: { data: AppData }) {
  const { meta, me, week, players } = data
  const sheets = useContext(SheetsContext)
  const characters = raidCharacters(me, sheets.byId)
  const [chosenId, setChosenId] = useState<number | null>(null)
  const character = characters.find((c) => c.id === chosenId) ?? characters[0]
  const proposed = week.raids.filter((raid) => !raid.was_skipped && !wasDone(raid))
  const best = new Set(
    meta.instances.flatMap(({ slug }) => [
      ...bestOptions(
        proposed.filter((raid) => raid.instance === slug),
        players,
      ),
    ]),
  )

  return (
    <DayGrid
      data={data}
      label="Fechas propuestas"
      hasSpecialDays
      header={
        <>
          <h2 className="font-display text-3xl leading-none font-semibold">Propuestas</h2>
          <CharacterPicker
            characters={characters}
            value={character}
            hasAny={activeCharacters(me).length > 0}
            onChange={setChosenId}
          />
        </>
      }
    >
      {(isOn, day) =>
        proposed
          .filter(isOn)
          .map((raid) => (
            <OptionCell
              key={raid.id}
              raid={raid}
              day={day}
              isBest={best.has(raid.id)}
              character={character}
              hasSeveral={characters.length > 1}
              data={data}
            />
          ))
      }
    </DayGrid>
  )
}

type PickerProps = {
  characters: Character[]
  value: Character | undefined
  hasAny: boolean
  onChange: (id: number) => void
}

const FEW = 3

/** Who answers in the buttons, next to the title. Only for people with more than one. */
function CharacterPicker({ characters, value, hasAny, onChange }: PickerProps) {
  if (!value) {
    return (
      <p className="text-soft">
        {hasAny ? 'A las raids van los de nivel 60.' : 'Para apuntarte, '}
        {!hasAny && (
          <Link to="/personajes" className="text-accent underline">
            añade tu personaje
          </Link>
        )}
      </p>
    )
  }
  if (characters.length === 1) return null
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 max-md:w-full">
      <p className="text-muted">Respondes con</p>
      {characters.length > FEW ? (
        <div className="w-60">
          <CharacterSelect
            label="Respondes con"
            value={value.id}
            onChange={onChange}
            options={characters.map((c) => ({
              id: c.id,
              name: c.name,
              wowClass: c.wow_class,
              role: c.role,
            }))}
          />
        </div>
      ) : (
        <div role="group" aria-label="Respondes con" className="flex min-w-0 gap-1.5 max-md:w-full">
          {characters.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={c.id === value.id}
              title={c.name}
              onClick={() => onChange(c.id)}
              className={`flex min-w-0 items-center gap-2 rounded border p-1 pr-3 text-left transition max-md:min-h-11 max-md:grow max-md:basis-0 ${
                c.id === value.id
                  ? 'border-ink bg-raised font-semibold'
                  : 'border-line opacity-55 hover:opacity-100'
              }`}
            >
              <CharacterFace characterId={c.id} wowClass={c.wow_class} className="size-7 border" />
              <span className="truncate">{c.name}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

type CellProps = {
  raid: Raid
  day: string
  isBest: boolean
  character: Character | undefined // the one that answers
  hasSeveral: boolean
  data: AppData
}

function OptionCell({ raid, day, isBest, character, hasSeveral, data }: CellProps) {
  const { meta, me, players, week, refresh } = data
  const instance = data.instances.get(raid.instance)!
  const sheets = useContext(SheetsContext)
  const { busy, error, run } = useAction()
  const { count } = getRoster(raid, players)
  const over = isOver(raid.starts_at)
  const mine = raid.signups.find((signup) => signup.player_id === me.id)
  const going = activeCharacters(me).find((c) => c.id === mine?.character_id)
  const isLate = toLocalInput(raid.starts_at, meta.timezone).slice(0, 10) !== day
  const about = `el ${formatDate(day, { weekday: 'long', day: 'numeric' }).replace(',', '')} a ${instance.name}`
  // Whoever goes, or whoever would go with the next click
  const goer = going ?? character
  const hasSave = goer && mine?.status !== 'no' && hasOtherSave(raid, week.saves, goer)

  const answer = (status: Status) =>
    void run(async () => {
      // Again the same one removes it, except with another character: that changes who goes
      const isSame = mine?.status === status && (status === 'no' || going?.id === character!.id)
      if (isSame) await api.deleteSignup(raid.id, me.id)
      else {
        // Someone who had changed their role for this date keeps it
        const role = going?.id === character!.id ? (mine?.role ?? undefined) : undefined
        await api.setSignup(raid.id, me.id, {
          status,
          ...(status !== 'no' && { character_id: character!.id, role }),
        })
      }
      await refresh()
    })

  const buttons = (isSmall: boolean) =>
    !over &&
    character && (
      <AnswerButtons
        value={mine?.status}
        disabled={busy}
        about={about}
        onChoose={answer}
        isSmall={isSmall}
      />
    )

  return (
    <div
      data-anchor
      className={`relative z-2 flex flex-col rounded-sm leading-tight ${
        // Its hour has passed. If there is no log, it goes away by itself
        over ? 'bg-raised text-muted opacity-50 hover:opacity-100' : raidLook(raid, isBest)
      }`}
    >
      <AnswersPopup
        raid={raid}
        data={data}
        about={about}
        className="flex w-full flex-col p-1 text-left max-md:items-center md:px-2 md:pt-1.5"
        actions={buttons(false)}
      >
        <span className="flex min-h-6 w-full items-center gap-x-1.5 max-md:justify-center">
          <span
            className={`font-semibold max-md:text-xs ${over || isBest ? '' : INSTANCE_TEXT[raid.instance]}`}
          >
            {instance.short_name}
          </span>
          {raid.part > 1 && <span className="text-sm max-md:hidden">parte {raid.part}</span>}
          {hasSeveral && going && mine?.status !== 'no' && (
            <CharacterFace
              characterId={going.id}
              wowClass={going.wow_class}
              className="ml-auto size-6 border max-md:hidden"
            />
          )}
        </span>
        <span className="flex w-full flex-wrap items-baseline justify-between gap-x-2 max-md:justify-center">
          <span className="max-md:text-sm">
            {formatTime(raid.starts_at, meta.timezone)}
            {isLate && <span className="block text-sm">madrugada</span>}
          </span>
          <strong className="font-display text-xl leading-tight font-semibold">
            <PeopleCount count={count} size={instance.size} isTight />
          </strong>
        </span>
        {!over && hasSave && (
          <span className={`text-sm max-md:hidden ${isBest ? 'font-semibold' : 'text-accent'}`}>
            Ya tienes save
          </span>
        )}
      </AnswersPopup>
      {needsAnswer(raid, me, sheets.byId) && (
        // Over a solid color, yellow needs an edge
        <PendingDot className="pointer-events-none absolute top-1 right-1 ring-2 ring-ground max-md:-top-1 max-md:-right-1 md:top-2.5 md:right-2.5" />
      )}
      {/* In a phone they don't fit: they are in the popup */}
      <div className="p-1 pt-0 max-md:hidden">{buttons(true)}</div>
      <ErrorText>{error}</ErrorText>
    </div>
  )
}
