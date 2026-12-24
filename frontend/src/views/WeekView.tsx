import { useState } from 'react'
import ClassName from '../components/ClassName'
import CreateRaidDialog from '../components/CreateRaidDialog'
import FinishButton from '../components/FinishButton'
import OptionsCard from '../components/OptionsCard'
import RaidBand from '../components/RaidBand'
import RoleIcon from '../components/RoleIcon'
import SignupPanel from '../components/SignupPanel'
import SkippedRaids from '../components/SkippedRaids'
import WeekHeader from '../components/WeekHeader'
import { Button, Link } from '../components/ui'
import type { AppData } from '../lib/context'
import { addDays, dayIndex, formatDate, formatTime, formatWhen, isOver, toLocalInput } from '../lib/dates'
import {
  INSTANCE_BG,
  bestOptions,
  deadBosses,
  getRoster,
  groupLabel,
  raidTitle,
  wasDone,
} from '../lib/roster'
import type { Raid } from '../lib/types'
import { useNow } from '../lib/useNow'

export default function WeekView({ data }: { data: AppData }) {
  const { meta, week } = data
  // Empty when it comes from the button, without a day
  const [newRaid, setNewRaid] = useState<{ day: string | null } | null>(null)
  // Like the reset, a day lasts until 05:00: at 01:00 we are still in the raid of last night
  const today = dayIndex(new Date(useNow()).toISOString(), week.starts_at)
  const days = Array.from({ length: 7 }, (_, index) => ({
    date: addDays(week.week, index),
    raids: week.raids.filter((raid) => dayIndex(raid.starts_at, week.starts_at) === index),
  }))

  // Each raid that was done has its card. The dates still to decide go together, one card per raid
  const shown = week.raids.filter((raid) => !raid.was_skipped)
  const skipped = week.raids.filter((raid) => raid.was_skipped)
  const done = shown.filter(wasDone)
  const undecided = meta.instances
    .map(({ slug }) => shown.filter((raid) => raid.instance === slug && !wasDone(raid)))
    .filter((raids) => raids.length > 0)
    .sort((a, b) => a[0].starts_at.localeCompare(b[0].starts_at))
  const best = new Set(undecided.flatMap((raids) => [...bestOptions(raids, data.players)]))

  return (
    <>
      <WeekHeader week={week} path="/">
        <Button variant="primary" onClick={() => setNewRaid({ day: null })}>
          Crear raid
        </Button>
      </WeekHeader>

      <section aria-label="Días de la semana" className="grid gap-1.5 md:grid-cols-7 md:gap-2">
        {days.map((day, index) => (
          <div
            key={day.date}
            aria-current={index === today ? 'date' : undefined}
            className={`flex items-center gap-3 rounded px-3 py-2 md:min-h-44 md:flex-col md:items-stretch md:py-3 ${
              index === today
                ? 'bg-raised outline-2 -outline-offset-2 outline-accent'
                : index < today
                  ? 'bg-panel/60'
                  : 'bg-panel'
            }`}
          >
            <div className="flex w-24 shrink-0 items-baseline justify-between gap-2 md:w-auto">
              <span className="text-muted capitalize">
                {formatDate(day.date, { weekday: 'short' })}
              </span>
              <span className="font-display text-2xl leading-none font-semibold">
                {formatDate(day.date, { day: 'numeric' })}
              </span>
            </div>
            <div className="flex min-w-0 grow flex-col gap-2">
              {day.raids.map((raid) => (
                <DayRaid
                  key={raid.id}
                  raid={raid}
                  date={day.date}
                  isBest={best.has(raid.id)}
                  data={data}
                />
              ))}
              {day.raids.length === 0 && (
                <button
                  type="button"
                  aria-label={`Crear raid el ${formatDate(day.date, { weekday: 'long', day: 'numeric' })}`}
                  onClick={() => setNewRaid({ day: day.date })}
                  className="min-h-11 grow rounded text-xl text-muted transition-colors hover:bg-raised hover:text-ink"
                >
                  +
                </button>
              )}
            </div>
            {index === today && (
              <strong className="font-display text-xl leading-none font-bold text-accent md:text-center">
                HOY
              </strong>
            )}
          </div>
        ))}
      </section>

      {week.raids.length === 0 && (
        <p className="text-soft">No hay raids esta semana. Toca un día para crear la primera.</p>
      )}
      <section aria-label="Raids de la semana" className="grid items-start gap-6 lg:grid-cols-2">
        {undecided.map((raids) =>
          raids.length > 1 ? (
            <OptionsCard key={raids[0].instance} raids={raids} data={data} />
          ) : (
            <RaidCard key={raids[0].id} raid={raids[0]} data={data} />
          ),
        )}
        {done.map((raid) => (
          <RaidCard key={raid.id} raid={raid} data={data} />
        ))}
      </section>
      {skipped.length > 0 && <SkippedRaids raids={skipped} data={data} />}

      {newRaid && (
        <CreateRaidDialog data={data} day={newRaid.day} onClose={() => setNewRaid(null)} />
      )}
    </>
  )
}

type DayRaidProps = { raid: Raid; date: string; isBest: boolean; data: AppData }

function DayRaid({ raid, date, isBest, data }: DayRaidProps) {
  const { meta, instances, players } = data
  const instance = instances.get(raid.instance)!
  const { count } = getRoster(raid, players)
  const over = isOver(raid.starts_at) || wasDone(raid)
  const summary = raid.was_skipped
    ? raid.is_retired
      ? 'Retirada'
      : 'No se hizo'
    : over
      ? `${deadBosses(raid).size}/${instance.bosses.length} bosses`
      : `${count} de ${instance.size}`
  const isLateNight = toLocalInput(raid.starts_at, meta.timezone).slice(0, 10) !== date
  return (
    <Link
      to={`/raid/${raid.id}`}
      className={`flex grow flex-wrap items-baseline gap-x-3 rounded-sm px-3 py-2 text-ground hover:brightness-110 md:flex-col md:gap-0.5 ${INSTANCE_BG[raid.instance]} ${
        isBest ? 'outline-2 outline-offset-2 outline-accent' : ''
      }`}
    >
      <strong className="font-display text-xl leading-tight">{raidTitle(raid, instance)}</strong>
      <span>
        {formatTime(raid.starts_at, meta.timezone)}
        {isLateNight && ' (madrugada)'}
      </span>
      <span className="font-semibold md:mt-auto">
        {summary}
      </span>
    </Link>
  )
}

const rosterRow = 'flex gap-x-4 py-2 first:pt-0 last:pb-0 max-sm:flex-col'
const rosterTitle =
  'flex w-28 shrink-0 items-center gap-1.5 self-start py-1 font-display text-xl leading-6 font-semibold'
const rosterNames =
  'grid min-w-0 grow grid-cols-2 gap-x-4 *:min-h-8 max-sm:text-[0.9375rem]'

function RaidCard({ raid, data }: { raid: Raid; data: AppData }) {
  const { meta, players, me, week, instances, refresh } = data
  const instance = instances.get(raid.instance)!
  const roster = getRoster(raid, players)
  const over = isOver(raid.starts_at)

  return (
    <article className="flex flex-col gap-5 overflow-hidden rounded bg-panel p-5 sm:p-6">
      <RaidBand
        instance={raid.instance}
        title={
          <Link to={`/raid/${raid.id}`} className="hover:underline">
            {raidTitle(raid, instance)}
          </Link>
        }
        aside={`${roster.count} / ${instance.size}`}
      >
        <p className="mt-1.5 text-ink first-letter:uppercase">
          {formatWhen(raid.starts_at, meta.timezone)}
        </p>
      </RaidBand>
      {raid.notes && <p className="wrap-anywhere whitespace-pre-line text-soft">{raid.notes}</p>}
      <dl className="flex flex-col divide-y divide-line">
          {roster.groups.map((group) => (
            <div key={group.role} className={rosterRow}>
              <dt className={rosterTitle}>
                {group.role && <RoleIcon role={group.role} />}
                {groupLabel(group.role)}
                <span className="text-muted">{group.members.length}</span>
              </dt>
              <dd className={rosterNames}>
                {group.members.map((member) => (
                  <ClassName
                    key={member.key}
                    name={member.name}
                    wowClass={member.wowClass}
                    characterId={member.characterId}
                  />
                ))}
              </dd>
            </div>
          ))}
          {roster.maybe.length > 0 && (
            <div className={rosterRow}>
              <dt className={rosterTitle}>
                Quizá
                <span className="text-muted">{roster.maybe.length}</span>
              </dt>
              <dd className={rosterNames}>
                {roster.maybe.map((member) => (
                  <ClassName
                    key={member.key}
                    name={member.name}
                    wowClass={member.wowClass}
                    characterId={member.characterId}
                  />
                ))}
              </dd>
            </div>
          )}
        </dl>
      <Link
        to={`/raid/${raid.id}`}
        className="flex min-h-11 items-center justify-between gap-4 rounded bg-ground px-4 hover:bg-raised"
      >
        <span>
          Bosses{' '}
          <strong>
            {deadBosses(raid).size}/{instance.bosses.length}
          </strong>
        </span>
        <span className="text-accent underline">Ver la raid</span>
      </Link>
      {!over && !wasDone(raid) && (
        <SignupPanel raid={raid} me={me} saves={week.saves} onChange={refresh} />
      )}
      {meta.is_admin && !wasDone(raid) && raid.part > 1 && (
        <FinishButton raid={raid} refresh={refresh} />
      )}
    </article>
  )
}
