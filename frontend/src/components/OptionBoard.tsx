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
import { SPOTS, SPOT_LABEL } from '../lib/spots'
import type { Raid } from '../lib/types'
import DayGrid from './DayGrid'
import PendingDot from './PendingDot'
import PeopleCount from './PeopleCount'
import SpotIcon from './SpotIcon'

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
  const isNew = needsAnswer(raid, me, sheets.byId)
  const isLate = toLocalInput(raid.starts_at, meta.timezone).slice(0, 10) !== day

  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={onOpen}
      className={`relative z-2 flex flex-col justify-between rounded-sm p-1 text-left leading-tight transition max-md:items-center md:px-2 md:py-1.5 lg:h-21 ${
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
        {isLate && <Moon />}
        {raid.part > 1 && (
          <span className={`text-sm whitespace-nowrap ${isNew ? 'max-xl:hidden' : 'max-md:hidden'}`}>
            parte {raid.part}
          </span>
        )}
      </span>
      {isNew && (
        <>
          {/* Dark in every card, because yellow is lost over a solid color */}
          <span className="absolute top-1.5 right-1.5 rounded-sm bg-ground px-1.5 text-sm leading-5 font-semibold text-accent max-lg:hidden">
            Nueva
          </span>
          <PendingDot className="absolute -top-1 -right-1 lg:hidden" />
        </>
      )}
      <span className="flex w-full flex-wrap items-baseline justify-between gap-x-2 max-md:justify-center">
        <span className="max-md:text-sm">{formatTime(raid.starts_at, meta.timezone)}</span>
        <strong className="font-display text-xl leading-tight font-semibold">
          <PeopleCount count={count} size={instance.size} isTight />
        </strong>
      </span>
      <span className="mt-1 flex w-full justify-between max-lg:hidden">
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

/** After midnight, but still in the column of the night before. */
function Moon() {
  return (
    <svg viewBox="0 0 24 24" className="size-3.5 shrink-0 max-md:hidden" role="img" aria-label="Madrugada">
      <title>De madrugada</title>
      <path fill="currentColor" d="M20.500 14.500A9 9 0 0 1 9.500 3.500a9 9 0 1 0 11 11Z" />
    </svg>
  )
}
