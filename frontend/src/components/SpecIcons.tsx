import { iconUrl } from '../lib/api'
import { TREE_ICONS } from '../lib/treeIcons'
import type { SheetSummary, WowClass } from '../lib/types'

type Props = { specs: SheetSummary['specs']; wowClass: WowClass }

/** The specs of a character. The one in use has a light around, and it is only a hint: someone can
 * be there for PvP or to farm. */
export default function SpecIcons({ specs, wowClass }: Props) {
  return (
    <span className="flex shrink-0 gap-1.5">
      {specs.map(({ name, is_active }, index) => (
        <img
          key={index}
          src={iconUrl(TREE_ICONS[`${wowClass} ${name}`])}
          alt={name}
          title={is_active && specs.length > 1 ? `${name}, en uso` : name}
          loading="lazy"
          className={`size-7 rounded border ${
            is_active && specs.length > 1
              ? 'border-accent shadow-[0_0_7px_#f2c53d99]'
              : 'border-black/60'
          }`}
        />
      ))}
    </span>
  )
}
