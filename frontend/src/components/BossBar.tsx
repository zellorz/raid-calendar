import { INSTANCE_BG } from '../lib/roster'
import type { InstanceSlug } from '../lib/types'
import SkullIcon from './SkullIcon'

type Props = { instance: InstanceSlug; dead: number; total: number }

/** How far a raid got: a piece of the bar for each boss. */
export default function BossBar({ instance, dead, total }: Props) {
  return (
    <span className="block">
      <span className="flex items-center gap-1.5 font-display text-xl leading-tight font-semibold max-md:justify-center">
        <SkullIcon className="size-4 max-md:hidden" />
        <span>
          {dead}/{total}
          <span className="sr-only"> bosses</span>
        </span>
      </span>
      <span className="mt-1 flex gap-px md:gap-0.5" aria-hidden="true">
        {Array.from({ length: total }, (_, index) => (
          <span
            key={index}
            className={`h-1.5 grow rounded-[1px] ${index < dead ? INSTANCE_BG[instance] : 'bg-white/20'}`}
          />
        ))}
      </span>
    </span>
  )
}
