import { useId, useRef, type ReactNode, type ToggleEvent } from 'react'
import type { AppData } from '../lib/context'
import { ANSWERS } from '../lib/answers'
import { getRoster, groupLabel } from '../lib/roster'
import { placePopup, popupBox } from '../lib/popover'
import type { Raid } from '../lib/types'
import { AnswerIcon } from './AnswerButtons'
import MemberGroup from './MemberGroup'
import RoleIcon from './RoleIcon'
import { Link } from './ui'

type Props = { raid: Raid; data: AppData; title: string; children: ReactNode; className?: string }

/** A button that opens who comes to a date, over the page, so nothing moves. The browser closes it
 * with Escape or with a click anywhere else. */
export default function AnswersPopup({ raid, data, title, children, className = '' }: Props) {
  const id = useId()
  const button = useRef<HTMLButtonElement>(null)
  const roster = getRoster(raid, data.players)

  function place(event: ToggleEvent<HTMLDivElement>) {
    if (event.newState !== 'open' || !button.current) return
    placePopup(event.currentTarget, button.current.closest('li')!.getBoundingClientRect(), 560)
  }

  return (
    <>
      <button
        ref={button}
        type="button"
        popoverTarget={id}
        aria-label={`Quién viene ${title}`}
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
          <h3 className="font-display text-2xl leading-none font-semibold first-letter:uppercase">
            {title.replace(/^el /, '')}
          </h3>
          <Link to={`/raid/${raid.id}`} className="text-accent underline">
            Ver la raid
          </Link>
        </div>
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
