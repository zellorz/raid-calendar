import type { ReactNode } from 'react'
import { QUALITY_COLOR, itemUrl } from '../lib/sheet'
import type { Item } from '../lib/types'
import type { useTooltip } from '../lib/useTooltip'
import ItemTooltip from './ItemTooltip'

const QUALITIES = Object.keys(QUALITY_COLOR) // in the order of the game

type Props<Id> = {
  id: Id // for the tooltip: the same item can be twice in a list
  item: Item
  tooltip: ReturnType<typeof useTooltip<Id>>
  details: (string | number | false | null)[]
  tooltipClass: string // how wide its text is
  children?: ReactNode
}

/** An item with its icon and the color of its quality. Pointing at it shows what it does. Its parent
 * has to be `relative`. */
export default function LootItem<Id>({
  id,
  item,
  tooltip,
  details,
  tooltipClass,
  children,
}: Props<Id>) {
  const isOpen = tooltip.open === id
  const color = QUALITY_COLOR[QUALITIES[item.quality]]
  return (
    <>
      <a
        href={itemUrl(item.id)}
        target="_blank"
        rel="noreferrer"
        {...tooltip.link(id)}
        className={`-mx-2 flex min-h-14 min-w-0 grow items-center gap-3 rounded px-2 py-1.5 transition-colors ${isOpen ? 'bg-raised' : ''}`}
      >
        <span
          className="size-10 shrink-0 overflow-hidden rounded border-2 bg-ground"
          style={{ borderColor: color }}
        >
          {item.icon && <img src={item.icon} alt="" loading="lazy" className="size-full" />}
        </span>
        <span className="min-w-0 leading-tight">
          <span className="block font-semibold" style={{ color }}>
            {item.name}
          </span>
          <span className="block text-sm text-soft">{details.filter(Boolean).join(', ')}</span>
          {children}
        </span>
      </a>
      {isOpen && (
        <ItemTooltip
          item={item}
          color={color}
          onTap={tooltip.close}
          className={`data-[side=bottom]:top-full data-[side=top]:bottom-full ${tooltipClass}`}
        />
      )}
    </>
  )
}
