import { useContext } from 'react'
import type { AppData } from '../lib/context'
import { formatTime, isOver, toLocalInput } from '../lib/dates'
import {
  INSTANCE_TEXT,
  bestOptions,
  getPlaces,
  needsAnswer,
  raidLook,
  wasDone,
} from '../lib/roster'
import { SheetsContext } from '../lib/sheetsContext'
import { OTHER_LABEL, SPOTS, SPOT_LABEL } from '../lib/spots'
import type { Raid, Signup } from '../lib/types'
import DayGrid from './DayGrid'
import PendingDot from './PendingDot'
import PeopleCount from './PeopleCount'
import SpotIcon, { StatusIcon } from './SpotIcon'

/** The dates to vote for, day by day. Among the ones of the same raid, the one with more people is
 * the only solid one. */
export default function OptionBoard({ data, onOpen }: { data: AppData; onOpen: (raid: Raid) => void }) {
  const { meta, week, players } = data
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
      fadesPast
      header={<h2 className="font-display text-3xl leading-none font-semibold">Semana</h2>}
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
              data={data}
              onOpen={() => onOpen(raid)}
            />
          ))
      }
    </DayGrid>
  )
}

type CellProps = { raid: Raid; day: string; isBest: boolean; data: AppData; onOpen: () => void }

function OptionCell({ raid, day, isBest, data, onOpen }: CellProps) {
  const { meta, me, players } = data
  const instance = data.instances.get(raid.instance)!
  const sheets = useContext(SheetsContext)
  const { spots, count } = getPlaces(raid, players)
  const over = isOver(raid.starts_at)
  const mine = raid.signups.find((signup) => signup.player_id === me.id)
  const isLate = toLocalInput(raid.starts_at, meta.timezone).slice(0, 10) !== day

  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={onOpen}
      className={`relative z-2 flex flex-col rounded-sm p-1 text-left leading-tight transition max-md:items-center md:px-2 md:py-1.5 ${
        // Its hour has passed. If there is no log, it goes away by itself
        over ? 'bg-raised text-muted opacity-50 hover:opacity-100' : raidLook(raid, isBest)
      }`}
    >
      <span className="flex min-h-5 w-full items-center gap-x-1.5 max-md:justify-center">
        <span
          className={`font-semibold max-md:text-xs ${over || isBest ? '' : INSTANCE_TEXT[raid.instance]}`}
        >
          {instance.short_name}
        </span>
        {raid.part > 1 && <span className="text-sm max-md:hidden">parte {raid.part}</span>}
        {mine && <MyAnswer signup={mine} />}
      </span>
      {needsAnswer(raid, me, sheets.byId) && (
        // Over a solid color, yellow needs an edge
        <PendingDot className="absolute top-1 right-1 ring-2 ring-ground max-md:-top-1 max-md:-right-1 md:top-2.5 md:right-2.5" />
      )}
      <span className="flex w-full flex-wrap items-baseline justify-between gap-x-2 max-md:justify-center">
        <span className="max-md:text-sm">
          {formatTime(raid.starts_at, meta.timezone)}
          {isLate && <span className="block text-sm">madrugada</span>}
        </span>
        <strong className="font-display text-xl leading-tight font-semibold">
          <PeopleCount count={count} size={instance.size} isTight />
        </strong>
      </span>
      <span className="mt-1 flex w-full justify-between max-md:hidden">
        {SPOTS.map((spot) => (
          <span key={spot} className="flex items-center gap-1" title={SPOT_LABEL[spot]}>
            <SpotIcon spot={spot} className="size-4" />
            <span className="sr-only">{SPOT_LABEL[spot]}: </span>
            {spots[spot].length}
          </span>
        ))}
      </span>
    </button>
  )
}

/** The button that this person has pressed. */
function MyAnswer({ signup }: { signup: Signup }) {
  const label =
    signup.status === 'yes' ? SPOT_LABEL[signup.spot ?? 'melee'] : OTHER_LABEL[signup.status]
  return (
    <span className="ml-auto max-md:hidden" title={`Tu respuesta: ${label}`}>
      <span className="sr-only">Tu respuesta: {label}. </span>
      {signup.status === 'yes' ? (
        <SpotIcon spot={signup.spot ?? 'melee'} className="size-6" />
      ) : (
        <StatusIcon status={signup.status} />
      )}
    </span>
  )
}
