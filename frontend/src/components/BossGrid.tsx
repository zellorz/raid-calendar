import { bossLogText } from '../lib/roster'
import type { BossLog, Instance } from '../lib/types'
import { tooltipBox } from '../lib/useTooltip'
import BossPortrait from './BossPortrait'

type Props = {
  instance: Instance
  kills: string[]
  earlier: string[] // killed in an earlier part of the same raid
  logs: BossLog[]
  links: Record<string, string>
}

/** The bosses of a raid by their face: crossed out the dead ones. The ones that are in a log open
 * there, in their kill or in the last try. */
export default function BossGrid({ instance, kills, earlier, logs, links }: Props) {
  return (
    <ul className="grid grid-cols-4 gap-x-2 gap-y-3 sm:grid-cols-5 sm:gap-3">
      {instance.bosses.map((boss) => {
        const isEarlier = earlier.includes(boss)
        const isDead = isEarlier || kills.includes(boss)
        const log = logs.find((entry) => entry.boss === boss)
        const result = isEarlier
          ? 'Cayó otro día'
          : log
            ? bossLogText(log)
            : isDead
              ? 'Muerto'
              : 'Pendiente'
        const link = links[boss]
        const face = (
          <>
              <span className="relative block aspect-square overflow-hidden rounded border-2 border-edge transition-colors in-[a]:group-hover:border-accent">
                <BossPortrait
                  boss={boss}
                  className={`size-full transition duration-200 ${isDead ? 'opacity-55 grayscale' : 'in-[a]:group-hover:brightness-115'}`}
                />
                {isDead && <Cross />}
                {!isDead && log && log.wipes > 0 && (
                  <span className="absolute right-0 bottom-0 rounded-tl bg-ground px-1.5 text-sm font-semibold tabular-nums">
                    {log.best_percent === null ? log.wipes : `${Math.ceil(log.best_percent)} %`}
                  </span>
                )}
              </span>
              {/* Without a mouse there is no pointing at it, so the name goes below */}
              <span className="mt-1 block text-center text-xs leading-tight text-soft in-[a]:text-accent in-[a]:underline pointer-fine:sr-only">
                {boss}, {result.toLowerCase()}
              </span>
              <span
                aria-hidden="true"
                className={`${tooltipBox} bottom-full left-1/2 mb-1.5 hidden w-max max-w-56 -translate-x-1/2 border-edge text-center pointer-fine:group-hover:block pointer-fine:group-focus-visible:block`}
              >
                <span className="block leading-tight font-semibold">{boss}</span>
                <span className={isDead ? 'text-[#3ddc3d]' : 'text-soft'}>{result}</span>
                {link && (
                  <span className="block text-sm text-accent">
                    {isDead ? 'Ver el kill en el log' : 'Ver el último intento en el log'}
                  </span>
                )}
              </span>
          </>
        )
        return (
          <li key={boss}>
            {link ? (
              <a href={link} target="_blank" rel="noreferrer" className="group relative block">
                {face}
              </a>
            ) : (
              <div className="group relative">{face}</div>
            )}
          </li>
        )
      })}
    </ul>
  )
}

function Cross() {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true" className="absolute inset-0 size-full">
      <path
        d="M16 13q34 32 70 73M85 15Q50 46 14 87"
        fill="none"
        stroke="#d6342c"
        strokeWidth="9"
        strokeLinecap="round"
        opacity=".9"
      />
    </svg>
  )
}
