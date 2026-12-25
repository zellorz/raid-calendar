import type { ReactNode } from 'react'
import type { Raid } from '../lib/types'
import BossPortrait from './BossPortrait'

type Props = { raid: Raid; boss: string; note?: ReactNode }

/** The name of a boss in a table of a raid. If it is in a log, it opens there. */
export default function BossRow({ raid, boss, note }: Props) {
  const link = raid.boss_links[boss]
  const content = (
    <>
      <BossPortrait boss={boss} className="size-8 shrink-0 rounded-sm text-sm! @max-sm:hidden" />
      <span className="min-w-0 leading-tight">
        <span className="block font-semibold group-hover:underline">{boss}</span>
        {note && <span className="block text-sm text-soft">{note}</span>}
      </span>
    </>
  )
  if (!link) return <span className="flex items-center gap-2.5">{content}</span>
  return (
    <a
      href={link}
      target="_blank"
      rel="noreferrer"
      title={raid.kills.includes(boss) ? 'Ver el kill en el log' : 'Ver el último intento en el log'}
      className="group flex items-center gap-2.5"
    >
      {content}
    </a>
  )
}
