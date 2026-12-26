import type { ReactNode } from 'react'
import type { Member } from '../lib/roster'
import ClassName from './ClassName'

type Props = { icon: ReactNode; label: string; members: Member[] }

/** People of the same role or with the same answer, in a popup or in a card. */
export default function MemberGroup({ icon, label, members }: Props) {
  return (
    <div className="flex gap-2 py-2 last:pb-0">
      <p className="flex w-28 shrink-0 items-center gap-2 self-start py-0.5 text-soft">
        {icon}
        {label}
        <span className="text-muted">{members.length}</span>
      </p>
      <ul className="grid min-w-0 grow grid-cols-[repeat(auto-fill,minmax(12rem,1fr))] gap-x-3">
        {members.map((member) => (
          <li key={member.key} className="flex min-w-0 flex-wrap items-center gap-x-1.5 py-0.5">
            <ClassName
              name={member.name}
              wowClass={member.wowClass}
              hasLink={false}
              isGuest={member.guestId !== undefined}
              // In a card, over the link that covers it all
              className={member.guestId === undefined ? '' : 'relative'}
            />
            {member.note && <span className="text-sm text-muted">{member.note}</span>}
          </li>
        ))}
      </ul>
    </div>
  )
}
