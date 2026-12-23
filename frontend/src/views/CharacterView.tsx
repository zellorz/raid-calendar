import { useEffect, useState } from 'react'
import ClassName from '../components/ClassName'
import TalentTrees from '../components/TalentTrees'
import { Button, Collapse, ErrorText, Link } from '../components/ui'
import { api, explain, pictureUrl } from '../lib/api'
import type { AppData } from '../lib/context'
import { formatWhen } from '../lib/dates'
import { CLASSES, allCharacters } from '../lib/roster'
import {
  LEFT_SLOTS,
  QUALITY_COLOR,
  RIGHT_SLOTS,
  SLOT_LABEL,
  WEAPON_SLOTS,
  formatItemLevel,
  formatNumber,
  isCosmetic,
  lacksEnchant,
  mainTree,
  profileLinks,
  statGroups,
} from '../lib/sheet'
import type { Picture, Sheet, SheetData, SheetItem, WowClass } from '../lib/types'
import { useAction } from '../lib/useAction'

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
  const { busy, error, run } = useAction()
  // The name is part of the question: after correcting it, the sheet is asked again
  const name = character?.name
  const canLoad = meta.has_sheets && name !== undefined

  useEffect(() => {
    if (!canLoad) return
    let isCurrent = true
    api.getSheet(characterId).then(
      (result) => isCurrent && setSheet(result),
      (caught: Error) => isCurrent && setLoadError(caught.message),
    )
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
        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
          <div>
            {/* With a sheet, the name goes over the character, like in the game */}
            {!info && (
              <h1 className="mb-2 font-display text-4xl leading-none font-bold sm:text-5xl">
                <ClassName
                  name={character.name}
                  wowClass={character.wow_class}
                  characterId={character.id}
                  hasLink={false}
                />
              </h1>
            )}
            {owner && (
              <p className="text-lg text-soft">
                Personaje de <strong className="font-semibold text-ink">{owner.name}</strong>
              </p>
            )}
          </div>
          {sheet && (
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              {info &&
                profileLinks(info).map(({ label, url }) => (
                  <a
                    key={label}
                    href={url}
                    target="_blank"
                    rel="noreferrer"
                    className="py-2 text-accent underline"
                  >
                    {label}
                  </a>
                ))}
              <Button
                disabled={busy}
                onClick={() => void run(async () => setSheet(await api.refreshSheet(characterId)))}
              >
                {busy ? 'Actualizando…' : 'Actualizar'}
              </Button>
            </div>
          )}
        </div>
      </header>

      {!meta.has_sheets && <p className="text-soft">Las fichas no están activadas en esta web.</p>}
      {canLoad && !sheet && !loadError && (
        <p className="text-muted">Preguntando a Blizzard. La primera vez tarda unos segundos…</p>
      )}
      <ErrorText>{loadError ?? error ?? (sheet?.error ? explain(sheet.error) : null)}</ErrorText>
      {sheet?.error && info && <p className="text-soft">Esto es lo último que teníamos.</p>}

      {info && (
        <>
          <section className={panel}>
            <Gear data={info} portrait={sheet.portrait} wowClass={character.wow_class} />
            <Stats data={info} wowClass={character.wow_class} />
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

type GearProps = { data: SheetData; portrait: Picture | null; wowClass: WowClass }

function Gear({ data, portrait, wowClass }: GearProps) {
  const [open, setOpen] = useState<string | null>(null)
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
            isOpen={open === slot}
            onToggle={() => setOpen(open === slot ? null : slot)}
          />
        )
      // With a two-hand weapon there is no off hand, and that is fine
      if (isCosmetic(slot) || slot === 'OFF_HAND') return null
      return (
        <li key={slot} className="flex min-h-14 items-center gap-3 text-muted">
          <span className="size-11 shrink-0 rounded border border-dashed border-edge" />
          {SLOT_LABEL[slot]}, vacío
        </li>
      )
    })

  return (
    <>
      <div className="grid gap-x-6 gap-y-1 md:grid-cols-2 xl:grid-cols-[1fr_36rem_1fr]">
        {/* On a phone the character goes first, and the boxes below in two rows of three */}
        <div className="grid grid-cols-3 items-start gap-3 self-start pb-6 sm:flex sm:justify-between md:max-xl:col-span-2 xl:order-2">
          <Facts data={data} wowClass={wowClass} />
          <Figure data={data} portrait={portrait} wowClass={wowClass} />
          <Vitals data={data} />
        </div>
        <ul className="xl:order-1">{column(LEFT_SLOTS)}</ul>
        <ul className="xl:order-3">{column(RIGHT_SLOTS)}</ul>
      </div>
      <ul className="mt-1 flex flex-wrap gap-x-6 border-t border-line pt-3 *:w-full sm:*:w-80">
        {column(WEAPON_SLOTS)}
      </ul>
      {data.sets.some((set) => set.active_effects.length > 0) && (
        <div className="mt-3 flex flex-wrap gap-x-10 gap-y-4 border-t border-line pt-4">
          {data.sets
            .filter((set) => set.active_effects.length > 0)
            .map((set) => (
              <div key={set.name}>
                <p className="font-semibold text-accent">{set.name}</p>
                <ul className={GREEN}>
                  {set.active_effects.map((effect) => (
                    <li key={effect}>{effect}</li>
                  ))}
                </ul>
              </div>
            ))}
        </div>
      )}
    </>
  )
}

/** The character with its name over the head, as others see it in the game. */
function Figure({ data, portrait, wowClass }: GearProps) {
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
          className="h-auto max-h-84 w-auto max-w-full"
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
  // Words are longer than numbers, and some specs are really long
  const wordSize = value.length > 9 ? 'text-base sm:text-lg' : 'text-xl sm:text-2xl'
  const size = /^\d/.test(value) ? 'text-3xl' : wordSize
  return (
    <div
      className="flex flex-col-reverse h-18.5 justify-center gap-1 rounded px-1.5 text-center"
      style={{ backgroundColor: `${color ?? '#a9adb4'}24` }}
    >
      <dt className="text-sm text-soft">{label}</dt>
      <dd className={`font-display leading-none font-semibold ${size}`} style={{ color }}>
        {value}
      </dd>
    </div>
  )
}

const boxes = 'contents sm:flex sm:w-30 sm:shrink-0 sm:flex-col sm:gap-3'

/** Who it is: level, race, and class with its main spec. */
function Facts({ data, wowClass }: { data: SheetData; wowClass: WowClass }) {
  const { label, color } = CLASSES[wowClass]
  const build = data.builds.find((candidate) => candidate.is_active)
  const spec = build && mainTree(build.trees)?.name
  return (
    <dl className={boxes}>
      <Box label="Level" value={String(data.level)} />
      {data.race && <Box label="Race" value={data.race} />}
      <Box label={spec ? label : 'Class'} value={spec ?? label} color={color} />
    </dl>
  )
}

/** The numbers that matter at a glance. */
function Vitals({ data }: { data: SheetData }) {
  const { health, power } = data.stats
  return (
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
  )
}

type ItemProps = { item: SheetItem; hasLevel: boolean; isOpen: boolean; onToggle: () => void }

function Item({ item, hasLevel, isOpen, onToggle }: ItemProps) {
  const color = QUALITY_COLOR[item.quality] ?? QUALITY_COLOR.COMMON
  return (
    // Open, the item and its text are a single box, like the tooltip of the game
    <li
      className={`rounded border transition-colors duration-250 ${isOpen ? 'bg-ground' : 'border-transparent'}`}
      style={isOpen ? { borderColor: color } : undefined}
    >
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={onToggle}
        className={`flex min-h-14 w-full items-center gap-3 rounded px-2 py-1.5 text-left ${isOpen ? '' : 'hover:bg-raised'}`}
      >
        <span className="relative size-11 shrink-0">
          <span
            className="block size-full overflow-hidden rounded border-2 bg-ground"
            style={{ borderColor: color }}
          >
            {item.icon && <img src={item.icon} alt="" loading="lazy" className="size-full" />}
          </span>
          {/* All of them or none */}
          {hasLevel && !isCosmetic(item.slot) && (
            <span className="absolute -right-1.5 -bottom-1.5 rounded bg-ground px-1 text-xs font-semibold tabular-nums">
              <span className="sr-only">Item level </span>
              {item.level}
            </span>
          )}
        </span>
        <span className="min-w-0 grow leading-snug">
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
      </button>
      <Collapse isOpen={isOpen}>
        <div className="px-2 pt-1 pb-3">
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
        </div>
      </Collapse>
    </li>
  )
}

function Stats({ data, wowClass }: { data: SheetData; wowClass: WowClass }) {
  return (
    <div className="mt-4 grid grid-cols-[repeat(auto-fit,minmax(13rem,1fr))] gap-4">
      {statGroups(data, wowClass).map((group) => (
        <div key={group.title} className="rounded border border-edge p-4">
          <h3 className="mb-2 font-semibold">{group.title}</h3>
          <dl>
            {group.rows.map((row) => (
              <div key={row.label} className="flex justify-between gap-4 py-0.5">
                <dt className="text-soft">{row.label}</dt>
                <dd className="shrink-0 tabular-nums">{row.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
    </div>
  )
}
