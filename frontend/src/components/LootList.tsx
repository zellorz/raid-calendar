import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import type { AppData } from '../lib/context'
import { allCharacters } from '../lib/roster'
import { itemUrl } from '../lib/sheet'
import type { Item, Raid } from '../lib/types'
import { useTooltip } from '../lib/useTooltip'
import CharacterFace from './CharacterFace'
import ClassName from './ClassName'
import LootItem from './LootItem'

const simple = (name: string) =>
  name.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim()

/** What a raid has given, and who has it. */
export default function LootList({ raid, data }: { raid: Raid; data: AppData }) {
  const [items, setItems] = useState<Map<number, Item>>(new Map())
  const tooltip = useTooltip<number>()
  const count = raid.loot.length

  useEffect(() => {
    let isOld = false
    api.getRaidItems(raid.id).then(
      (found) => !isOld && setItems(new Map(found.map((item) => [item.id, item]))),
      () => undefined, // without them there are still the names
    )
    return () => {
      isOld = true
    }
  }, [raid.id, count])

  return (
    <ul>
      {raid.loot.map((award) => {
        const item = items.get(award.item_id)
        return (
          <li
            key={award.id}
            className="relative flex min-h-15 items-center justify-between gap-4 border-b border-line last:border-b-0 max-sm:flex-wrap max-sm:gap-y-0 max-sm:pb-2"
          >
            {item ? (
              <LootItem
                id={award.id}
                item={item}
                tooltip={tooltip}
                details={[
                  item.slot,
                  item.kind !== item.slot && item.kind,
                  item.level,
                  award.is_offspec && 'offspec',
                ]}
                tooltipClass="-left-2 w-84 max-w-full"
              />
            ) : (
              <a
                href={itemUrl(award.item_id)}
                target="_blank"
                rel="noreferrer"
                className="wrap-anywhere underline decoration-edge underline-offset-3 hover:decoration-ink"
              >
                {award.item_name}
              </a>
            )}
            <Winner name={award.awarded_to} raid={raid} data={data} />
          </li>
        )
      })}
    </ul>
  )
}

type WinnerProps = { name: string | null; raid: Raid; data: AppData }

/** Gargul only writes the name. Ours have their page, and the guests at least their class. */
function Winner({ name, raid, data }: WinnerProps) {
  if (!name) return <span className="text-muted sm:w-60 sm:shrink-0">Desencantado</span>
  const is = (other: { name: string }) => simple(other.name) === simple(name)
  const character = [...allCharacters(data).values()].find(is)
  const wowClass = character?.wow_class ?? raid.guests.find(is)?.wow_class
  return (
    <span className="flex items-center gap-3 sm:w-60 sm:shrink-0">
      <CharacterFace characterId={character?.id} wowClass={wowClass} className="size-10" />
      <ClassName
        name={character?.name ?? name}
        wowClass={wowClass}
        characterId={character?.id}
        isGuest={!character}
        className="min-w-0"
      />
    </span>
  )
}
