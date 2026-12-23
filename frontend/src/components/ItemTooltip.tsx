import { itemUrl } from '../lib/sheet'
import { tooltipBox } from '../lib/useTooltip'

type Props = {
  item: {
    id: number
    slot: string
    kind: string
    stats: string[]
    bonuses: string[]
    effects: string[]
    item_set?: { name: string; active_effects: string[] } | null
  }
  color: string
  onTap: () => void
  className: string // where it goes, next to its item
}

const GREEN = 'text-[#3ddc3d]' // bonuses, like in the game

/** What an item does, in short. For all the rest there is Wowhead. */
export default function ItemTooltip({ item, color, onTap, className }: Props) {
  return (
    <div
      data-tooltip
      onClick={onTap}
      // On top if its item is in the lower half of the screen, for the places that let it choose
      ref={(box) => {
        const top = box?.parentElement?.getBoundingClientRect().top ?? 0
        if (box) box.dataset.side = top > window.innerHeight / 2 ? 'top' : 'bottom'
      }}
      className={`${tooltipBox} ${className}`}
      // A touch of the color of the item
      style={{
        borderColor: color,
        backgroundImage: `radial-gradient(circle at top right, ${color}30, transparent 75%)`,
      }}
    >
      <p className="flex flex-wrap justify-between gap-x-4 text-muted">
        <span>{item.slot}</span>
        {item.kind !== item.slot && <span>{item.kind}</span>}
      </p>
      {item.stats.map((stat) => (
        <p key={stat}>{stat}</p>
      ))}
      {item.bonuses.map((bonus) => (
        <p key={bonus} className={GREEN}>
          {bonus}
        </p>
      ))}
      {item.effects.map((effect) => (
        <p key={effect} className={`mt-1 ${GREEN}`}>
          {effect}
        </p>
      ))}
      {item.item_set && (
        <div className="mt-2">
          <p className="text-accent">{item.item_set.name}</p>
          {item.item_set.active_effects.map((effect) => (
            <p key={effect} className={GREEN}>
              {effect}
            </p>
          ))}
        </div>
      )}
      <p className="mt-2 text-xs text-muted pointer-coarse:hidden">Clic para abrirlo en Wowhead</p>
      {/* Without a mouse, a tap on the item is for this text, so the link goes here */}
      <a
        href={itemUrl(item.id)}
        target="_blank"
        rel="noreferrer"
        className="mt-1 -mb-2 flex min-h-11 w-fit items-center text-accent underline pointer-fine:hidden"
      >
        Ver en Wowhead
      </a>
    </div>
  )
}
