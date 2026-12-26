import { INSTANCE_BG, INSTANCE_TEXT } from '../lib/roster'
import type { InstanceSlug } from '../lib/types'
import SkullIcon from './SkullIcon'

type Props = { instance: InstanceSlug; dead: number; total: number; isLarge?: boolean; isTotal?: boolean }

/** How far a raid got: a piece of the bar for each boss. The small one goes in the calendar, where a
 * phone has no room for the skull. With `isTotal` it counts several nights, so nobody cleared it. */
export default function BossBar({ instance, dead, total, isLarge = false, isTotal = false }: Props) {
  return (
    <span className="block">
      <span
        className={`flex items-center gap-1.5 font-display leading-tight font-semibold ${
          isLarge ? 'text-2xl' : 'text-xl max-md:justify-center'
        }`}
      >
        <SkullIcon className={isLarge ? 'size-5' : 'size-4 max-md:hidden'} />
        <span>
          {dead}/{total}
          <span className="sr-only"> bosses</span>
        </span>
        {isLarge && !isTotal && dead === total && (
          <span className={`ml-auto ${INSTANCE_TEXT[instance]}`}>Raid cleared!</span>
        )}
      </span>
      <span
        className={`flex ${isLarge ? 'mt-1.5 gap-1' : 'mt-1 gap-px md:gap-0.5'}`}
        aria-hidden="true"
      >
        {Array.from({ length: total }, (_, index) => (
          <span
            key={index}
            className={`grow rounded-[1px] ${isLarge ? 'h-2' : 'h-1.5'} ${
              index < dead ? INSTANCE_BG[instance] : 'bg-white/20'
            }`}
          />
        ))}
      </span>
    </span>
  )
}
