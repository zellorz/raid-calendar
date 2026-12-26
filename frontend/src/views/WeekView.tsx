import { useState } from 'react'
import { AnswerIcon } from '../components/AnswerButtons'
import ClassName from '../components/ClassName'
import AdminRaidDialog from '../components/AdminRaidDialog'
import CreateRaidDialog from '../components/CreateRaidDialog'
import DoneCard from '../components/DoneCard'
import FinishButton from '../components/FinishButton'
import OptionsCard from '../components/OptionsCard'
import PeopleCount from '../components/PeopleCount'
import RaidBand from '../components/RaidBand'
import RoleIcon from '../components/RoleIcon'
import SignupPanel from '../components/SignupPanel'
import SkippedRaids from '../components/SkippedRaids'
import SpecialDayDialog from '../components/SpecialDayDialog'
import WeekBoard from '../components/WeekBoard'
import WeekHeader from '../components/WeekHeader'
import { Button, Link } from '../components/ui'
import { ANSWERS } from '../lib/answers'
import type { AppData } from '../lib/context'
import { formatWhen, isOver } from '../lib/dates'
import {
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
  const isPast = useNow() >= Date.parse(week.ends_at)
  const [isProposing, setIsProposing] = useState(false)
  const [isAdding, setIsAdding] = useState(false)
  const [isMarking, setIsMarking] = useState(false)

  // The dates still to decide go together, one card per raid. What was done goes apart, below
  const shown = week.raids.filter((raid) => !raid.was_skipped)
  const skipped = week.raids.filter((raid) => raid.was_skipped)
  const done = shown.filter(wasDone)
  const undecided = meta.instances
    .map(({ slug }) => shown.filter((raid) => raid.instance === slug && !wasDone(raid)))
    .filter((raids) => raids.length > 0)
    .sort((a, b) => a[0].starts_at.localeCompare(b[0].starts_at))

  return (
    <>
      <WeekHeader week={week} path="/">
        <div className="flex flex-wrap gap-2">
          {meta.is_admin && (
            <>
              <Button onClick={() => setIsMarking(true)}>Señalar un día</Button>
              <Button onClick={() => setIsAdding(true)}>Crear raid</Button>
            </>
          )}
          {!isPast && (
            <Button variant="primary" onClick={() => setIsProposing(true)}>
              Proponer fechas
            </Button>
          )}
        </div>
      </WeekHeader>

      <WeekBoard data={data} />

      {week.raids.length === 0 && (
        <p className="text-soft">Todavía no hay fechas propuestas para esta semana.</p>
      )}
      {undecided.length > 0 && (
        <section aria-label="Raids por decidir" className={cards(undecided.length)}>
          {undecided.map((raids) =>
            raids.length > 1 ? (
              <OptionsCard key={raids[0].instance} raids={raids} data={data} />
            ) : (
              <RaidCard key={raids[0].id} raid={raids[0]} data={data} />
            ),
          )}
        </section>
      )}
      {done.length > 0 && (
        <section aria-labelledby="done" className={undecided.length > 0 ? 'mt-6' : ''}>
          <h2 id="done" className="mb-4 font-display text-3xl leading-none font-semibold">
            Raids hechas
          </h2>
          <div className={cards(done.length)}>
            {done.map((raid) => (
              <DoneCard key={raid.id} raid={raid} data={data} />
            ))}
          </div>
        </section>
      )}
      {skipped.length > 0 && <SkippedRaids raids={skipped} data={data} />}

      {isMarking && <SpecialDayDialog data={data} onClose={() => setIsMarking(false)} />}
      {isAdding && <AdminRaidDialog data={data} onClose={() => setIsAdding(false)} />}
      {isProposing && (
        <CreateRaidDialog data={data} day={null} onClose={() => setIsProposing(false)} />
      )}
    </>
  )
}

/** The three raids in one row. Without room for that, the third one goes right under the first. */
function cards(count: number): string {
  const three =
    'xl:grid-cols-3 lg:max-xl:grid-rows-[auto_1fr] lg:max-xl:[&>:nth-child(2)]:row-span-2'
  return `grid items-start gap-6 lg:grid-cols-2 ${count === 3 ? three : count > 3 ? 'xl:grid-cols-3' : ''}`
}

const rosterRow = 'flex gap-x-4 py-2 first:pt-0 last:pb-0 max-sm:flex-col'
const rosterTitle =
  'flex w-28 shrink-0 items-center gap-1.5 self-start py-1 font-display text-xl leading-6 font-semibold'
const rosterNames =
  'grid min-w-0 grow gap-x-4 *:min-h-8 max-sm:grid-cols-2 max-sm:text-[0.9375rem] @md:grid-cols-2'

/** A raid with only one date, so there is room for who goes. */
function RaidCard({ raid, data }: { raid: Raid; data: AppData }) {
  const { meta, players, me, week, instances, refresh } = data
  const instance = instances.get(raid.instance)!
  const roster = getRoster(raid, players)
  const over = isOver(raid.starts_at)

  return (
    <article className="@container flex flex-col gap-5 overflow-hidden rounded bg-panel p-5 sm:p-6">
      <RaidBand
        instance={raid.instance}
        title={
          <Link to={`/raid/${raid.id}`} className="hover:underline">
            {raidTitle(raid, instance)}
          </Link>
        }
        aside={<PeopleCount count={roster.count} size={instance.size} />}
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
          {[
            { title: 'Quizá', status: 'maybe' as const, members: roster.maybe },
            { title: 'No van', status: 'no' as const, members: roster.absent },
          ].map(
            ({ title, status, members }) =>
              members.length > 0 && (
                <div key={title} className={rosterRow}>
                  <dt className={rosterTitle}>
                    <AnswerIcon status={status} className={`size-4 ${ANSWERS[status].text}`} />
                    {title}
                    <span className="text-muted">{members.length}</span>
                  </dt>
                  <dd className={rosterNames}>
                    {members.map((member) => (
                      <ClassName
                        key={member.key}
                        name={member.name}
                        wowClass={member.wowClass}
                        characterId={member.characterId}
                      />
                    ))}
                  </dd>
                </div>
              ),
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
      {!over && (
        <SignupPanel raid={raid} me={me} saves={week.saves} onChange={refresh} />
      )}
      {meta.is_admin && raid.part > 1 && (
        <FinishButton raid={raid} refresh={refresh} />
      )}
    </article>
  )
}
