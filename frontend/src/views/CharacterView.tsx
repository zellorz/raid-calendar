import { useEffect, useState } from 'react'
import ClassName from '../components/ClassName'
import SiteLink from '../components/SiteLink'
import TalentTrees from '../components/TalentTrees'
import { ErrorText, Link } from '../components/ui'
import { api, explain, pictureUrl } from '../lib/api'
import type { AppData } from '../lib/context'
import { formatWhen } from '../lib/dates'
import { CLASSES, INSTANCE_TEXT, allCharacters, findSave, saveLabel } from '../lib/roster'
import {
  LEFT_SLOTS,
  OPEN_UPWARDS,
  QUALITY_COLOR,
  RESISTANCES,
  RIGHT_SLOTS,
  SLOT_LABEL,
  WEAPON_SLOTS,
  formatItemLevel,
  formatNumber,
  isCosmetic,
  itemUrl,
  lacksEnchant,
  keyStats,
  mainSpec,
  profileLinks,
  statGroups,
} from '../lib/sheet'
import { tooltipBox, useTooltip } from '../lib/useTooltip'
import type { CharacterRaids, Picture, Sheet, SheetData, SheetItem, WowClass } from '../lib/types'

const panel = 'rounded bg-panel p-5 sm:p-6'
const GREEN = 'text-[#3ddc3d]' // bonuses, like in the game
const heading = 'font-display text-3xl leading-none font-semibold'

/** Gear, talents and stats of a character, as Blizzard has them. */
export default function CharacterView({ characterId, data }: { characterId: number; data: AppData }) {
  const { players, meta } = data
  const character = allCharacters(players).get(characterId)
  const owner = players.find((player) => player.id === character?.player_id)
  const [sheet, setSheet] = useState<Sheet | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  // The name is part of the question: after correcting it, the sheet is asked again
  const name = character?.name
  const canLoad = meta.has_sheets && name !== undefined

  useEffect(() => {
    if (!canLoad) return
    let isCurrent = true
    async function load() {
      const saved = await api.getSheet(characterId)
      if (isCurrent) setSheet(saved)
      // What we have is shown at once, and in the meantime we ask if there is something newer
      const latest = await api.refreshSheet(characterId).catch(() => saved)
      if (isCurrent && !latest.error) setSheet(latest)
    }
    load().catch((caught: Error) => isCurrent && setLoadError(caught.message))
    return () => {
      isCurrent = false
    }
  }, [characterId, name, canLoad])

  if (!character) return <p className="text-soft">Ese personaje ya no existe.</p>
  const info = sheet?.data

  return (
    <>
      <header>
        <Link to="/personajes" className="text-accent underline">
          Personajes
        </Link>
        <div className="mt-3 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
          <div>
            {info ? (
              // The name goes over the character, like in the game
              <p className="font-display text-3xl leading-none font-semibold">
                Level {[info.level, info.race, mainSpec(info)].filter(Boolean).join(' ')}{' '}
                <span style={{ color: CLASSES[character.wow_class].color }}>
                  {CLASSES[character.wow_class].label}
                </span>
              </p>
            ) : (
              <h1 className="font-display text-4xl leading-none font-bold sm:text-5xl">
                <ClassName
                  name={character.name}
                  wowClass={character.wow_class}
                  characterId={character.id}
                  hasLink={false}
                />
              </h1>
            )}
            {owner && <p className="mt-2 text-soft">Personaje de {owner.name}</p>}
          </div>
          {info && (
            <ul className="flex flex-wrap gap-2">
              {profileLinks(info).map((link) => (
                <li key={link.label}>
                  <SiteLink {...link} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </header>

      {!meta.has_sheets && <p className="text-soft">Las fichas no están activadas en esta web.</p>}
      {canLoad && !sheet && !loadError && (
        <p className="text-muted">Preguntando a Blizzard. La primera vez tarda unos segundos…</p>
      )}
      <ErrorText>{loadError ?? (sheet?.error ? explain(sheet.error) : null)}</ErrorText>
      {sheet?.error && info && <p className="text-soft">Esto es lo último que teníamos.</p>}

      {info && (
        <>
          <section className={panel}>
            {/* On a wide screen the items go down the right side, next to all the rest */}
            <div className="grid gap-x-8 gap-y-6 lg:grid-cols-[1fr_23rem] lg:grid-rows-[auto_1fr]">
              <Summary data={info} portrait={sheet.portrait} wowClass={character.wow_class} />
              <Gear data={info} />
              <div className="space-y-4 self-start">
                <Stats data={info} wowClass={character.wow_class} />
                <Raids characterId={characterId} data={data} />
              </div>
            </div>
          </section>
          <section className={panel}>
            <h2 className={`${heading} mb-4`}>Talentos</h2>
            <TalentTrees data={info} />
          </section>
          <p className="text-muted">
            {sheet.updated_at && `Actualizado el ${formatWhen(sheet.updated_at, meta.timezone)}. `}
            Blizzard solo cambia estos datos cuando el personaje se desconecta del juego.
          </p>
        </>
      )}
    </>
  )
}

/** The items. The text of each one opens over the page, so nothing moves around it. */
function Gear({ data }: { data: SheetData }) {
  const tooltip = useTooltip<string>()
  const items = new Map(data.items.map((item) => [item.slot, item]))
  const column = (slots: string[]) =>
    slots.map((slot) => {
      const item = items.get(slot)
      if (item)
        return (
          <Item
            key={slot}
            item={item}
            hasLevel={data.item_level !== null}
            tooltip={tooltip}
          />
        )
      // With a two-hand weapon there is no off hand, and that is fine
      if (slot === 'OFF_HAND') return null
      return (
        <li key={slot} className="flex min-h-13 items-center gap-3 px-2 text-muted">
          <span className="size-10 shrink-0 rounded border border-dashed border-edge" />
          {SLOT_LABEL[slot]}, vacío
        </li>
      )
    })

  return (
    <div className="lg:col-start-2 lg:row-span-2 lg:row-start-1">
      <div className="grid gap-x-6 md:max-lg:grid-cols-2">
        <ul>{column(LEFT_SLOTS)}</ul>
        <ul>{column(RIGHT_SLOTS)}</ul>
      </div>
      <ul className="mt-2 border-t border-line pt-2 md:max-lg:grid md:max-lg:grid-cols-2 md:max-lg:gap-x-6">
        {column(WEAPON_SLOTS)}
      </ul>
    </div>
  )
}

type SummaryProps = { data: SheetData; portrait: Picture | null; wowClass: WowClass }

/** The character, with what matters most for its spec on one side and its vitals on the other. */
function Summary({ data, portrait, wowClass }: SummaryProps) {
  const { health, power } = data.stats
  return (
    // On a phone the character goes first, and the boxes below in two rows of three
    <div className="grid grid-cols-3 items-start gap-3 sm:flex sm:justify-between">
      <dl className={boxes}>
        {keyStats(data, wowClass).map(({ label, value }) => (
          <Box key={label} label={label} value={value} color={CLASSES[wowClass].color} />
        ))}
      </dl>
      <Figure data={data} portrait={portrait} wowClass={wowClass} />
      <dl className={boxes}>
        {data.item_level != null && (
          <Box label="Item level" value={formatItemLevel(data.item_level)} />
        )}
        {health != null && (
          <Box label="Health" value={formatNumber(health)} color={BAR_COLOR.Health} />
        )}
        {power != null && data.power_name && (
          <Box
            label={data.power_name}
            value={formatNumber(power)}
            color={BAR_COLOR[data.power_name]}
          />
        )}
      </dl>
    </div>
  )
}

/** The character with its name over the head, as others see it in the game. */
function Figure({ data, portrait, wowClass }: SummaryProps) {
  return (
    <div className="flex min-w-0 flex-col items-center gap-3 max-sm:order-first max-sm:col-span-3">
      <div
        className="max-w-72 text-center"
        // A long weapon moves the body away from the middle of the picture, and the name follows it
        style={portrait ? { translate: `${(portrait.center - 0.5) * 50}%` } : undefined}
      >
        <h1
          className="text-2xl leading-tight font-semibold text-balance"
          style={{ color: CLASSES[wowClass].color }}
        >
          {data.title ?? data.name}
        </h1>
        {data.guild && <p className="text-soft">&lt;{data.guild}&gt;</p>}
      </div>
      {portrait && (
        <img
          src={pictureUrl(portrait.id)}
          width={portrait.width}
          height={portrait.height}
          alt={`${data.name} con su equipo`}
          className="h-auto max-h-84 w-auto max-w-full lg:max-h-116 xl:max-h-144"
        />
      )}
    </div>
  )
}

// The bars of the game, a bit lighter to be read on a dark background
const BAR_COLOR: Record<string, string> = {
  Health: '#6fd08c',
  Mana: '#7db4ff',
  Rage: '#ff8f85',
  Energy: '#f2d95c',
}

type BoxProps = { label: string; value: string; color?: string }

function Box({ label, value, color }: BoxProps) {
  return (
    <div
      className="flex h-18.5 flex-col-reverse justify-center gap-1 rounded px-1.5 text-center"
      style={{ backgroundColor: `${color ?? '#a9adb4'}24` }}
    >
      <dt className="text-sm text-soft">{label}</dt>
      <dd className="font-display text-3xl leading-none font-semibold" style={{ color }}>
        {value}
      </dd>
    </div>
  )
}

const boxes = 'contents sm:flex sm:w-28 xl:w-32 sm:shrink-0 sm:flex-col sm:gap-3'

type ItemProps = {
  item: SheetItem
  hasLevel: boolean
  tooltip: ReturnType<typeof useTooltip<string>>
}

function Item({ item, hasLevel, tooltip }: ItemProps) {
  const isOpen = tooltip.open === item.slot
  const color = QUALITY_COLOR[item.quality] ?? QUALITY_COLOR.COMMON
  return (
    <li className="relative">
      <a
        href={itemUrl(item.item_id)}
        target="_blank"
        rel="noreferrer"
        {...tooltip.link(item.slot)}
        className={`flex min-h-13 w-full items-center gap-3 rounded border px-2 py-1 text-left ${isOpen ? 'bg-[#121419] max-lg:rounded-b-none lg:rounded-l-none' : 'border-transparent'}`}
        style={
          isOpen
            ? {
                borderColor: color,
                backgroundImage: `linear-gradient(to right, ${color}30, transparent)`,
              }
            : undefined
        }
      >
        <span className="relative size-10 shrink-0">
          <span
            className="block size-full overflow-hidden rounded border-2 bg-ground"
            style={{ borderColor: color }}
          >
            {item.icon && <img src={item.icon} alt="" loading="lazy" className="size-full" />}
          </span>
          {/* All of them or none */}
          {hasLevel && !isCosmetic(item.slot) && (
            <span className="absolute -right-1.5 -bottom-1 rounded bg-ground px-1 text-xs font-semibold tabular-nums">
              <span className="sr-only">Item level </span>
              {item.level}
            </span>
          )}
        </span>
        <span className="min-w-0 grow leading-tight">
          <span className="block font-semibold wrap-break-word" style={{ color }}>
            {item.name}
          </span>
          {item.enchants.map((enchant) => (
            <span key={enchant} className={`block text-sm ${GREEN}`}>
              {enchant}
            </span>
          ))}
          {lacksEnchant(item) && <span className="block text-sm text-danger">Not enchanted</span>}
        </span>
      </a>
      {isOpen && <ItemText item={item} color={color} onTap={tooltip.close} />}
    </li>
  )
}

type ItemTextProps = { item: SheetItem; color: string; onTap: () => void }

/** It grows out of the item: to the left if there is room, or over the ones below. */
function ItemText({ item, color, onTap }: ItemTextProps) {
  // The last ones grow upwards, so they don't end up out of the screen
  const side = OPEN_UPWARDS.includes(item.slot) ? 'lg:bottom-0' : 'lg:top-0'
  return (
    <div
      data-tooltip
      onClick={onTap}
      className={`${tooltipBox} max-lg:inset-x-0 max-lg:top-full max-lg:-mt-px max-lg:rounded-t-none lg:right-full lg:-mr-px lg:min-h-full lg:w-76 lg:rounded-r-none max-lg:starting:-translate-y-1 lg:starting:translate-x-2 ${side}`}
      // A touch of the color of the item, stronger next to it
      style={{
        borderColor: color,
        backgroundImage: `radial-gradient(circle at top right, ${color}30, transparent 75%)`,
      }}
    >
      <p className="flex flex-wrap justify-between gap-x-4 text-muted">
        <span>{SLOT_LABEL[item.slot] ?? item.slot}</span>
        {item.kind !== SLOT_LABEL[item.slot] && <span>{item.kind}</span>}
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
        href={itemUrl(item.item_id)}
        target="_blank"
        rel="noreferrer"
        className="mt-1 -mb-2 flex min-h-11 w-fit items-center text-accent underline pointer-fine:hidden"
      >
        Ver en Wowhead
      </a>
    </div>
  )
}

function Stats({ data, wowClass }: { data: SheetData; wowClass: WowClass }) {
  const groups = statGroups(data, wowClass)
  return (
    <div
      className={`grid gap-4 sm:auto-rows-fr sm:grid-cols-2 ${groups.length === 3 ? 'xl:grid-cols-3' : ''}`}
    >
      {groups.map((group) => (
        <section key={group.title} className="flex flex-col rounded bg-ground px-4 pt-3.5 pb-2">
          <h3 className="mb-1.5 font-display text-xl leading-none font-semibold">
            {group.title}
          </h3>
          <dl className="divide-y divide-line">
            {group.rows.map((row) => (
              <div key={row.label} className="flex items-baseline justify-between gap-3 py-1.5">
                <dt className="text-sm text-soft">{row.label}</dt>
                <dd className="shrink-0 font-semibold tabular-nums">{row.value}</dd>
              </div>
            ))}
            </dl>
            {group.title === 'Defense' && <Resistances data={data} />}
          </section>
        ))}
    </div>
  )
}

/** What it has done with the group, and what it can still do this week. */
function Raids({ characterId, data }: { characterId: number; data: AppData }) {
  const { meta, week } = data
  const [raids, setRaids] = useState<CharacterRaids | null>(null)

  useEffect(() => {
    api.getCharacterRaids(characterId).then(setRaids, () => {}) // only an extra
  }, [characterId])

  const total = meta.instances.reduce((sum, instance) => sum + instance.bosses.length, 0)
  const title = 'mb-2.5 font-display text-xl leading-none font-semibold'
  return (
    <section className="grid gap-x-8 gap-y-4 rounded bg-ground px-4 pt-3.5 pb-4 sm:grid-cols-[2fr_3fr]">
      <div>
        <h3 className={title}>Raids</h3>
        <dl className="grid grid-cols-2 gap-3">
          <Tile label="Con el grupo" value={raids ? String(raids.raids) : '…'} />
          <Tile label="Bosses" value={raids ? `${raids.bosses}/${total}` : '…'} />
        </dl>
      </div>
      <div>
        <h3 className={title}>Saves de esta semana</h3>
        <dl className="grid grid-cols-3 gap-3">
          {meta.instances.map((instance) => {
            const save = findSave(week.saves, characterId, instance.slug)
            return (
              <Tile
                key={instance.slug}
                label={instance.short_name}
                value={save ? saveLabel(save.bosses, instance) : 'Libre'}
                className={save ? INSTANCE_TEXT[instance.slug] : 'text-muted'}
              />
            )
          })}
        </dl>
      </div>
    </section>
  )
}

function Tile({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <div className="flex flex-col-reverse gap-1 rounded bg-panel px-1 py-2.5 text-center">
      <dt className="text-sm text-soft">{label}</dt>
      <dd className={`font-display text-2xl leading-none font-semibold ${className ?? ''}`}>
        {value}
      </dd>
    </div>
  )
}

/** They hardly matter these days, so they are small and at the end. */
function Resistances({ data }: { data: SheetData }) {
  const known = RESISTANCES.filter(({ key }) => key in data.stats)
  if (known.length === 0) return null
  return (
    <div className="mt-auto border-t border-line pt-2 pb-1.5">
      <h4 className="mb-1 text-sm text-soft">Resistances</h4>
      <dl className="flex justify-between gap-1">
        {known.map(({ key, label, color }) => (
          <div key={key} className="flex flex-col-reverse text-center">
            <dt className="text-xs text-muted">{label}</dt>
            <dd className="leading-tight font-semibold tabular-nums" style={{ color }}>
              {formatNumber(data.stats[key])}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
