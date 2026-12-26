import type { AppData } from '../lib/context'
import { INSTANCE_BG, INSTANCE_TEXT, allCharacters, deadBosses, wasDone } from '../lib/roster'
import type { Outing, Raid } from '../lib/types'
import BossBar from './BossBar'
import CharacterFace from './CharacterFace'
import DayGrid from './DayGrid'
import OutingPopup from './OutingPopup'
import RaidScene from './RaidScene'
import { Link } from './ui'

const title = 'font-display text-3xl leading-none font-semibold'

/** The raids of the group in a week, day by day. */
export function DoneBoard({ data, hasSpecialDays }: { data: AppData; hasSpecialDays: boolean }) {
  const done = data.week.raids.filter((raid) => !raid.was_skipped && wasDone(raid))
  return (
    <DayGrid
      data={data}
      label="Raids hechas, por días"
      header={<h2 className={title}>Raids hechas</h2>}
      hasSpecialDays={hasSpecialDays}
    >
      {(isOn) => done.filter(isOn).map((raid) => <DoneCell key={raid.id} raid={raid} data={data} />)}
    </DayGrid>
  )
}

/** Everything our characters have done in a week: with the group, two of them or one alone. */
export function OutingBoard({ data }: { data: AppData }) {
  const { week } = data
  return (
    <DayGrid
      data={data}
      label="Lo que ha hecho cada uno, por días"
      header={
        <>
          <h2 className={title}>Raids de todos</h2>
          <p className="text-muted">Con el grupo o por su cuenta</p>
        </>
      }
    >
      {(isOn) =>
        // The ones of the group first, because they are bigger
        week.outings
          .filter(isOn)
          .sort((a, b) => Number(b.raid_id !== null) - Number(a.raid_id !== null))
          .map((outing) => {
            const raid = week.raids.find((raid) => raid.id === outing.raid_id)
            return raid ? (
              <DoneCell key={raid.id} raid={raid} data={data} outing={outing} />
            ) : (
              <OutingCell
                key={`${outing.instance}${outing.reports[0]}${outing.starts_at}`}
                outing={outing}
                data={data}
              />
            )
          })
      }
    </DayGrid>
  )
}

/** A raid of the group. */
function DoneCell({ raid, data, outing }: { raid: Raid; data: AppData; outing?: Outing }) {
  const instance = data.instances.get(raid.instance)!
  const dead = deadBosses(raid).size
  const total = instance.bosses.length
  return (
    <Link
      to={`/raid/${raid.id}`}
      className={`group relative isolate z-2 flex min-h-20 flex-col overflow-hidden rounded-sm p-1 leading-tight max-md:text-center md:px-2.5 md:py-1.5 ${
        raid.is_live ? 'outline-2 outline-accent' : ''
      }`}
    >
      <span className="absolute inset-0 -z-1 transition group-hover:brightness-140">
        <RaidScene instance={raid.instance} isBand />
        <span className="absolute inset-0 bg-ground/65" />
      </span>
      <span className={`font-semibold max-md:text-xs ${INSTANCE_TEXT[raid.instance]}`}>
        {instance.short_name}
      </span>
      {raid.is_live && <span className="text-sm text-accent max-md:sr-only">En curso</span>}
      {/* It doesn't fit in a phone, and the whole bar says it too */}
      {dead === total && <span className="text-sm max-md:hidden">Raid cleared!</span>}
      <span className="mt-auto">
        {outing && <Faces ids={outing.character_ids} data={data} limit={5} />}
        <BossBar instance={raid.instance} dead={dead} total={total} />
      </span>
    </Link>
  )
}

type FacesProps = { ids: number[]; data: AppData; limit: number }

/** Who of us went. The rest of them, as a number. */
function Faces({ ids, data, limit }: FacesProps) {
  const characters = allCharacters(data.players)
  const ours = ids.flatMap((id) => characters.get(id) ?? [])
  const shown = ours.length > limit ? ours.slice(0, limit - 1) : ours
  return (
    <span className="flex items-center max-md:hidden">
      {shown.map((character) => (
        <CharacterFace
          key={character.id}
          characterId={character.id}
          wowClass={character.wow_class}
          className="size-6 border not-first:-ml-1.5"
        />
      ))}
      {ours.length > shown.length && (
        <span className="ml-1 text-sm">+{ours.length - shown.length}</span>
      )}
    </span>
  )
}

/** A raid that some of us did with other people: one line, because there can be many. */
function OutingCell({ outing, data }: { outing: Outing; data: AppData }) {
  const instance = data.instances.get(outing.instance)!
  const characters = allCharacters(data.players)
  const ours = outing.character_ids.flatMap((id) => characters.get(id) ?? [])
  const score = `${outing.bosses.length}/${instance.bosses.length}`
  return (
    <OutingPopup
      outing={outing}
      data={data}
      label={`${instance.name}, ${score} bosses, con ${ours.map((character) => character.name).join(' y ')}`}
      className="relative z-2 flex min-h-8 w-full items-center gap-1 overflow-hidden rounded-sm bg-raised pr-1 pl-2 text-left leading-tight transition hover:brightness-130 max-md:justify-center"
    >
      <span className={`absolute inset-y-0 left-0 w-1 ${INSTANCE_BG[outing.instance]}`} />
      <span className={`grow truncate max-lg:hidden ${INSTANCE_TEXT[outing.instance]}`}>
        {instance.short_name}
      </span>
      <span className="font-display text-lg leading-none font-semibold max-lg:grow max-md:grow-0">
        {score}
      </span>
      <Faces ids={outing.character_ids} data={data} limit={3} />
    </OutingPopup>
  )
}
