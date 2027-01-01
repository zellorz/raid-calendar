import { useState, type ReactNode } from 'react'
import type { AppData } from '../lib/context'
import { INSTANCE_TEXT, allCharacters, deadBosses, wasDone } from '../lib/roster'
import type { InstanceSlug, Outing, Raid } from '../lib/types'
import { tooltipBox } from '../lib/useTooltip'
import BossBar from './BossBar'
import CharacterFace from './CharacterFace'
import ClassName from './ClassName'
import DayGrid from './DayGrid'
import FindLogs from './FindLogs'
import LiveLabel from './LiveLabel'
import OutingPopup from './OutingPopup'
import RaidScene from './RaidScene'
import SkullIcon from './SkullIcon'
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
          {week.is_current && <FindLogs data={data} />}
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
            return (
              <WithNames
                key={raid?.id ?? `${outing.instance}${outing.reports[0]}${outing.starts_at}`}
                outing={outing}
                data={data}
              >
                {raid ? (
                  <DoneCell raid={raid} data={data} outing={outing} />
                ) : (
                  <OutingCell outing={outing} data={data} />
                )}
              </WithNames>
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
      <Backdrop instance={raid.instance} />
      <span className={`font-semibold max-md:text-xs ${INSTANCE_TEXT[raid.instance]}`}>
        {instance.short_name}
      </span>
      {raid.is_live && <LiveLabel isShort className="text-sm" />}
      {/* It doesn't fit in a phone, and the whole bar says it too */}
      {dead === total && <span className="text-sm max-md:hidden">Raid cleared!</span>}
      <span className="mt-auto">
        {outing && <Faces ids={outing.character_ids} data={data} limit={5} className="my-1" />}
        <BossBar instance={raid.instance} dead={dead} total={total} />
      </span>
    </Link>
  )
}

type FacesProps = { ids: number[]; data: AppData; limit: number; size?: string; className?: string }

/** Who of us went. The rest of them, as a number. */
function Faces({ ids, data, limit, size = 'size-6', className = '' }: FacesProps) {
  const characters = allCharacters(data)
  const ours = ids.flatMap((id) => characters.get(id) ?? [])
  const shown = ours.length > limit ? ours.slice(0, limit - 1) : ours
  return (
    <span className={`flex items-center gap-[3px] max-lg:hidden ${className}`}>
      {shown.map((character) => (
        <CharacterFace
          key={character.id}
          characterId={character.id}
          wowClass={character.wow_class}
          className={`${size} rounded-sm border`}
        />
      ))}
      {ours.length > shown.length && (
        <span className="ml-0.5 text-sm">+{ours.length - shown.length}</span>
      )}
    </span>
  )
}

/** A raid that some of us did with other people: only one line, to not take it for one of the group. */
function OutingCell({ outing, data }: { outing: Outing; data: AppData }) {
  const instance = data.instances.get(outing.instance)!
  const characters = allCharacters(data)
  const ours = outing.character_ids.flatMap((id) => characters.get(id) ?? [])
  const [dead, total] = [outing.bosses.length, instance.bosses.length]
  return (
    <OutingPopup
      outing={outing}
      data={data}
      label={`${instance.name}${outing.is_live ? ', en curso' : ''}, ${dead}/${total} bosses, con ${ours.map((character) => character.name).join(' y ')}`}
      className={`group relative isolate flex w-full items-center justify-between overflow-hidden rounded-sm p-1 leading-tight max-md:flex-col md:px-1.5 ${
        outing.is_live ? 'outline-2 outline-accent md:h-14 md:pb-5.5' : 'md:h-9'
      }`}
    >
      <Backdrop instance={outing.instance} />
      <span className="md:text-left">
        <span className={`block font-semibold max-md:text-xs ${INSTANCE_TEXT[outing.instance]}`}>
          {instance.short_name}
        </span>
        {outing.is_live && (
          <LiveLabel
            isShort
            className="text-sm leading-none md:absolute md:bottom-1.5 md:left-1.5"
          />
        )}
      </span>
      <span className="flex items-center gap-2">
        <span className="flex items-center gap-1 font-display text-lg leading-none font-semibold">
          <SkullIcon className="size-3.5 max-md:hidden" />
          {dead}/{total}
        </span>
        <Faces
          ids={outing.character_ids}
          data={data}
          limit={2}
          size={ours.length > 1 ? 'size-5' : 'size-6'}
        />
      </span>
    </OutingPopup>
  )
}

/** The place of the raid, dark enough to read over it. */
function Backdrop({ instance }: { instance: InstanceSlug }) {
  return (
    <span className="absolute inset-0 -z-1 transition group-hover:brightness-140">
      <RaidScene instance={instance} isBand />
      <span className="absolute inset-0 bg-ground/65" />
    </span>
  )
}

const TIP_WIDTH = 240 // px, more or less

/** With the mouse over a raid, the names of all of us who went: the faces are too small. A click does
 * the same as ever. */
function WithNames({ outing, data, children }: { outing: Outing; data: AppData; children: ReactNode }) {
  const [isOpen, setIsOpen] = useState(false)
  const characters = allCharacters(data)
  const ours = outing.character_ids
    .flatMap((id) => characters.get(id) ?? [])
    .sort((a, b) => a.name.localeCompare(b.name))
  const others = outing.people - ours.length
  return (
    <div
      className={`relative flex flex-col ${isOpen ? 'z-20' : 'z-2'}`}
      onPointerEnter={(event) => event.pointerType === 'mouse' && setIsOpen(true)}
      onPointerLeave={() => setIsOpen(false)}
      onClick={() => setIsOpen(false)}
      onFocus={(event) => event.target.matches(':focus-visible') && setIsOpen(true)}
      onBlur={() => setIsOpen(false)}
    >
      {children}
      {isOpen && ours.length > 0 && (
        <div
          role="tooltip"
          // Where there is room for it
          ref={(box) => {
            const place = box?.parentElement?.getBoundingClientRect()
            if (!box || !place) return
            const isRight = place.left + TIP_WIDTH > document.documentElement.clientWidth
            const isAbove = place.bottom + box.offsetHeight > window.innerHeight
            box.style[isRight ? 'right' : 'left'] = '0'
            box.style[isAbove ? 'bottom' : 'top'] = 'calc(100% + 4px)'
          }}
          className={`${tooltipBox} w-max border-edge`}
        >
          <ul className={ours.length > 8 ? 'grid grid-cols-2 gap-x-5' : ''}>
            {ours.map((character) => (
              <li key={character.id} className="py-0.5 whitespace-nowrap">
                <ClassName name={character.name} wowClass={character.wow_class} hasLink={false} />
              </li>
            ))}
          </ul>
          {others > 0 && <p className="mt-1 text-sm text-muted">y {others} de fuera</p>}
        </div>
      )}
    </div>
  )
}
