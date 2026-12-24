import type { ReactNode } from 'react'
import { INSTANCE_TEXT } from '../lib/roster'
import type { InstanceSlug } from '../lib/types'
import RaidScene from './RaidScene'

type Props = { instance: InstanceSlug; title: ReactNode; aside?: ReactNode; children?: ReactNode }

/** The top of a raid card, with its landscape. */
export default function RaidBand({ instance, title, aside, children }: Props) {
  return (
    <div className="relative -mx-5 -mt-5 flex min-h-40 items-end justify-between gap-4 px-5 pb-4 sm:-mx-6 sm:-mt-6 sm:px-6">
      <RaidScene instance={instance} isBand />
      {/* Dark at the bottom, where the text is, to melt into the card */}
      <div className="absolute inset-0 bg-linear-to-t from-panel via-panel/60 to-transparent" />
      <div className="relative">
        <h2
          className={`font-display text-2xl leading-none font-semibold @md:text-3xl ${INSTANCE_TEXT[instance]}`}
        >
          {title}
        </h2>
        {children}
      </div>
      {aside && (
        <strong className="relative font-display text-2xl leading-none whitespace-nowrap @md:text-3xl">
          {aside}
        </strong>
      )}
    </div>
  )
}
