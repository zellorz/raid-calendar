import { useState } from 'react'
import AdminRaidDialog from '../components/AdminRaidDialog'
import CreateRaidDialog from '../components/CreateRaidDialog'
import { DoneBoard } from '../components/DoneBoard'
import DoneCard from '../components/DoneCard'
import OptionBoard from '../components/OptionBoard'
import ProposalDialog from '../components/ProposalDialog'
import SkippedRaids from '../components/SkippedRaids'
import SpecialDayDialog from '../components/SpecialDayDialog'
import WeekHeader from '../components/WeekHeader'
import { Button } from '../components/ui'
import type { AppData } from '../lib/context'
import { wasDone } from '../lib/roster'
import { useNow } from '../lib/useNow'

type Props = { data: AppData; openRaidId: number | null }

export default function WeekView({ data, openRaidId }: Props) {
  const { meta, week } = data
  const isPast = useNow() >= Date.parse(week.ends_at)
  const [isProposing, setIsProposing] = useState(false)
  const [isAdding, setIsAdding] = useState(false)
  const [openId, setOpenId] = useState(openRaidId)
  const [isMarking, setIsMarking] = useState(false)

  const shown = week.raids.filter((raid) => !raid.was_skipped)
  const skipped = week.raids.filter((raid) => raid.was_skipped)
  const done = shown.filter(wasDone)
  // A week that has passed only has what was done
  const hasOptions = !isPast || done.length < shown.length

  const opened = shown.find((raid) => raid.id === openId && !wasDone(raid))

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

      {hasOptions && <OptionBoard data={data} onOpen={(raid) => setOpenId(raid.id)} />}
      {hasOptions && done.length === shown.length && (
        <p className="text-soft">No hay fechas por votar.</p>
      )}
      {(done.length > 0 || !hasOptions) && (
        <section className={hasOptions ? 'mt-4' : ''}>
          <div className="mb-6">
            <DoneBoard data={data} hasSpecialDays={!hasOptions} />
          </div>
          {done.length === 0 && <p className="text-soft">Esa semana no hicimos ninguna.</p>}
          <div className={cards(done.length)}>
            {done.map((raid) => (
              <DoneCard key={raid.id} raid={raid} data={data} />
            ))}
          </div>
        </section>
      )}
      {skipped.length > 0 && <SkippedRaids raids={skipped} data={data} />}

      {opened && <ProposalDialog raid={opened} data={data} onClose={() => setOpenId(null)} />}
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
