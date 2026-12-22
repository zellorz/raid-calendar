import { useState } from 'react'
import RaidForm from '../components/RaidForm'
import ShareButton from '../components/ShareButton'
import SignupBar from '../components/SignupBar'
import WeekHeader from '../components/WeekHeader'
import { Button, Link } from '../components/ui'
import { api } from '../lib/api'
import type { AppData } from '../lib/context'
import { addDays, dayIndex, formatDate, formatTime, formatWhen, isOver, toLocalInput } from '../lib/dates'
import { INSTANCE_BG, INSTANCE_TEXT, ROLE_PLURAL, getRoster } from '../lib/roster'
import { navigate } from '../lib/router'
import type { Raid } from '../lib/types'

export default function WeekView({ data }: { data: AppData }) {
  const { meta, week } = data
  const [newRaidDay, setNewRaidDay] = useState<string | null>(null)
  const days = Array.from({ length: 7 }, (_, index) => ({
    date: addDays(week.week, index),
    raids: week.raids.filter((raid) => dayIndex(raid.starts_at, week.starts_at) === index),
  }))

  return (
    <>
      <WeekHeader week={week} path="/">
        <Button variant="primary" onClick={() => setNewRaidDay(addDays(week.week, 3))}>
          Crear raid
        </Button>
      </WeekHeader>

      <section aria-label="Días de la semana" className="grid gap-1.5 md:grid-cols-7 md:gap-2">
        {days.map((day) => (
          <div
            key={day.date}
            className="flex items-center gap-3 rounded bg-panel px-3 py-2 md:min-h-44 md:flex-col md:items-stretch md:py-3"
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
                <DayRaid key={raid.id} raid={raid} date={day.date} data={data} />
              ))}
              {day.raids.length === 0 && (
                <button
                  type="button"
                  aria-label={`Crear raid el ${formatDate(day.date, { weekday: 'long', day: 'numeric' })}`}
                  onClick={() => setNewRaidDay(day.date)}
                  className="min-h-11 grow rounded text-xl text-muted transition-colors hover:bg-raised hover:text-ink"
                >
                  +
                </button>
              )}
            </div>
          </div>
        ))}
      </section>

      {week.raids.length === 0 && (
        <p className="text-soft">No hay raids esta semana. Toca un día para crear la primera.</p>
      )}
      <section aria-label="Raids de la semana" className="grid items-start gap-6 lg:grid-cols-2">
        {week.raids.map((raid) => (
          <RaidCard key={raid.id} raid={raid} data={data} />
        ))}
      </section>

      {newRaidDay && (
        <RaidForm
          title="Crear raid"
          instances={meta.instances}
          initial={{ instance: 'barrow_deeps', starts_at: `${newRaidDay}T21:30`, notes: '' }}
          onClose={() => setNewRaidDay(null)}
          onSubmit={async (values) => {
            const raid = await api.createRaid(values)
            setNewRaidDay(null)
            // The chosen date can belong to another week
            if (raid.week !== week.week) navigate(`/?semana=${raid.week}`)
            else await data.refresh()
          }}
        />
      )}
    </>
  )
}

function DayRaid({ raid, date, data }: { raid: Raid; date: string; data: AppData }) {
  const { meta, instances, players } = data
  const instance = instances.get(raid.instance)!
  const { count } = getRoster(raid, instance, players)
  const isLateNight = toLocalInput(raid.starts_at, meta.timezone).slice(0, 10) !== date
  return (
    <Link
      to={`/raid/${raid.id}`}
      className={`flex grow flex-wrap items-baseline gap-x-3 rounded-sm px-3 py-2 text-ground hover:brightness-110 md:flex-col md:gap-0.5 ${INSTANCE_BG[raid.instance]}`}
    >
      <strong className="font-display text-xl leading-tight">{instance.name}</strong>
      <span>
        {formatTime(raid.starts_at, meta.timezone)}
        {isLateNight && ' (madrugada)'}
      </span>
      <span className="font-semibold md:mt-auto">
        {count} de {instance.size}
      </span>
    </Link>
  )
}

function RaidCard({ raid, data }: { raid: Raid; data: AppData }) {
  const { meta, players, me, week, instances, refresh } = data
  const instance = instances.get(raid.instance)!
  const roster = getRoster(raid, instance, players)
  const over = isOver(raid.starts_at)

  return (
    <article className="flex flex-col gap-5 rounded bg-panel p-5 sm:p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-3xl leading-none font-semibold">
            <Link to={`/raid/${raid.id}`} className={`hover:underline ${INSTANCE_TEXT[raid.instance]}`}>
              {instance.name}
            </Link>
          </h2>
          <p className="mt-1.5 text-soft first-letter:uppercase">
            {formatWhen(raid.starts_at, meta.timezone)}
          </p>
        </div>
        <strong className="font-display text-3xl leading-none whitespace-nowrap">
          {roster.count} / {instance.size}
        </strong>
      </div>
      {raid.notes && <p className="wrap-anywhere whitespace-pre-line text-soft">{raid.notes}</p>}
      <dl className="flex flex-col gap-2.5">
        {roster.groups.map((group) => (
          <div key={group.role} className="flex items-baseline gap-3">
            <dt className="w-18 shrink-0 text-muted">{ROLE_PLURAL[group.role]}</dt>
            <dd className="flex min-w-0 grow flex-wrap gap-x-3 wrap-anywhere">
              {group.members.map((member) => (
                <span key={member.key} style={{ color: member.color }}>
                  {member.name}
                </span>
              ))}
            </dd>
            {!over && group.missing > 0 && (
              <dd className="whitespace-nowrap text-accent">
                {group.missing === 1 ? 'falta 1' : `faltan ${group.missing}`}
              </dd>
            )}
          </div>
        ))}
        {roster.maybe.length > 0 && (
          <div className="flex items-baseline gap-3">
            <dt className="w-18 shrink-0 text-muted">Quizá</dt>
            <dd className="wrap-anywhere text-soft">{roster.maybe.join(', ')}</dd>
          </div>
        )}
      </dl>
      {over ? (
        <p className="text-soft">
          {raid.kills.length > 0
            ? `${raid.kills.length} de ${instance.bosses.length} jefes. `
            : 'Falta apuntar los jefes. '}
          <Link to={`/raid/${raid.id}`} className="text-accent underline">
            Ver la raid
          </Link>
        </p>
      ) : (
        <>
          <SignupBar raid={raid} me={me} saves={week.saves} onChange={refresh} />
          {roster.pending.length > 0 && (
            <p className="wrap-anywhere text-muted">
              Por contestar: {roster.pending.join(', ')}
            </p>
          )}
          <div>
            <ShareButton raid={raid} instance={instance} players={players} timezone={meta.timezone} />
          </div>
        </>
      )}
    </article>
  )
}
