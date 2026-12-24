import { useId, useRef, type ReactNode, type ToggleEvent } from 'react'
import type { AppData } from '../lib/context'
import { ANSWERS } from '../lib/answers'
import { getRoster, groupLabel, type Member } from '../lib/roster'
import type { Raid } from '../lib/types'
import { AnswerIcon } from './AnswerButtons'
import ClassName from './ClassName'
import RoleIcon from './RoleIcon'
import { Link } from './ui'

type Props = { raid: Raid; data: AppData; title: string; children: ReactNode; className?: string }

const GAP = 6
const MARGIN = 12 // to the edges of the window

/** A button that opens who comes to a date, over the page, so nothing moves. The browser closes it
 * with Escape or with a click anywhere else. */
export default function AnswersPopup({ raid, data, title, children, className = '' }: Props) {
  const id = useId()
  const button = useRef<HTMLButtonElement>(null)
  const roster = getRoster(raid, data.players)

  /** Right under the button or over it, wherever there is more room. */
  function place(event: ToggleEvent<HTMLDivElement>) {
    if (event.newState !== 'open' || !button.current) return
    const popup = event.currentTarget
    const row = button.current.closest('li')!.getBoundingClientRect()
    const page = document.documentElement
    const width = Math.min(Math.max(row.width, 480), page.clientWidth - 2 * MARGIN)
    popup.style.width = `${width}px`
    popup.style.left = `${window.scrollX + Math.max(MARGIN, Math.min(row.left, page.clientWidth - MARGIN - width))}px`
    const below = window.innerHeight - row.bottom - GAP - MARGIN
    const above = row.top - GAP - MARGIN
    const isBelow = popup.scrollHeight <= below || below >= above
    popup.style.maxHeight = `${isBelow ? below : above}px`
    const top = isBelow ? row.bottom + GAP : row.top - GAP - popup.offsetHeight
    popup.style.top = `${window.scrollY + top}px`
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
        className="absolute inset-auto m-0 overflow-y-auto rounded border border-edge bg-[#121419] bg-linear-to-b from-white/8 to-transparent to-60% p-4 text-ink shadow-xl shadow-black/70 transition-opacity duration-150 motion-reduce:transition-none starting:opacity-0"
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
            <Group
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
                <Group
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

function Group({ icon, label, members }: { icon: ReactNode; label: string; members: Member[] }) {
  return (
    <div className="flex gap-3 py-2 last:pb-0">
      <p className="flex w-28 shrink-0 items-center gap-2 self-start py-0.5 text-soft">
        {icon}
        {label}
        <span className="text-muted">{members.length}</span>
      </p>
      <ul className="grid min-w-0 grow grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-x-3">
        {members.map((member) => (
          <li key={member.key} className="min-w-0 py-0.5">
            <ClassName name={member.name} wowClass={member.wowClass} hasLink={false} />
          </li>
        ))}
      </ul>
    </div>
  )
}
