import { useId, useRef, type ReactNode, type ToggleEvent } from 'react'
import type { AppData } from '../lib/context'
import { ANSWERS } from '../lib/answers'
import { formatWhen } from '../lib/dates'
import { INSTANCE_TEXT, deadBosses, getRoster, groupLabel, raidTitle } from '../lib/roster'
import { placePopup, popupBox } from '../lib/popover'
import type { Raid } from '../lib/types'
import { AnswerIcon } from './AnswerButtons'
import BossBar from './BossBar'
import MemberGroup from './MemberGroup'
import RoleIcon from './RoleIcon'
import { Link } from './ui'

type Props = {
  raid: Raid
  data: AppData
  about: string // "el sábado 26 a Hyjal Summit"
  actions?: ReactNode // to answer from here in a phone, where they don't fit outside
  children: ReactNode
  className?: string
}

/** A button that opens who comes to a date, over the page, so nothing moves. The browser closes it
 * with Escape or with a click anywhere else. */
export default function AnswersPopup({ raid, data, about, actions, children, className = '' }: Props) {
  const id = useId()
  const button = useRef<HTMLButtonElement>(null)
  const instance = data.instances.get(raid.instance)!
  const roster = getRoster(raid, data.players)

  function place(event: ToggleEvent<HTMLDivElement>) {
    if (event.newState !== 'open' || !button.current) return
    placePopup(event.currentTarget, button.current.closest('[data-anchor]')!.getBoundingClientRect(), 560)
  }

  return (
    <>
      <button
        ref={button}
        type="button"
        popoverTarget={id}
        aria-label={`Quién viene ${about}`}
        className={className}
      >
        {children}
      </button>
      <div
        id={id}
        popover="auto"
        onToggle={place}
        className={popupBox}
      >
        <div className="mb-3 flex items-baseline justify-between gap-4">
          <div>
            <h3
              className={`font-display text-2xl leading-none font-semibold ${INSTANCE_TEXT[raid.instance]}`}
            >
              {raidTitle(raid, instance)}
            </h3>
            <p className="mt-1 text-soft first-letter:uppercase">
              {formatWhen(raid.starts_at, data.meta.timezone)}
            </p>
          </div>
          <Link to={`/raid/${raid.id}`} className="text-accent underline">
            Ver la raid
          </Link>
        </div>
        {raid.notes && (
          <p className="mb-3 wrap-anywhere whitespace-pre-line text-soft">{raid.notes}</p>
        )}
        {raid.part > 1 && (
          <div className="mb-3">
            <BossBar
              instance={raid.instance}
              dead={deadBosses(raid).size}
              total={instance.bosses.length}
              isLarge
            />
          </div>
        )}
        {actions && <div className="mb-2 md:hidden">{actions}</div>}
        <div className="flex flex-col divide-y divide-line">
          {roster.groups.map((group) => (
            <MemberGroup
              key={group.role}
              icon={group.role && <RoleIcon role={group.role} className="size-4" />}
              label={groupLabel(group.role)}
              members={group.members}
            />
          ))}
          {(['maybe', 'no'] as const).map((status) => {
            const members = status === 'maybe' ? roster.maybe : roster.absent
            return (
              members.length > 0 && (
                <MemberGroup
                  key={status}
                  icon={<AnswerIcon status={status} className={`size-4 ${ANSWERS[status].text}`} />}
                  label={status === 'maybe' ? 'Quizá' : 'No van'}
                  members={members}
                />
              )
            )
          })}
        </div>
      </div>
    </>
  )
}
