import { useEffect, useState } from 'react'
import ClassName from '../components/ClassName'
import TalentTrees from '../components/TalentTrees'
import { Button, ErrorText, Link } from '../components/ui'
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
import type { Picture, Sheet, SheetData, SheetItem } from '../lib/types'
import { useAction } from '../lib/useAction'

const panel = 'rounded bg-panel p-5 sm:p-6'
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
  const build = info?.builds.find((candidate) => candidate.is_active)
  const spec = build && mainTree(build.trees)?.name

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link to="/personajes" className="text-accent underline">
            Personajes
          </Link>
          <h1 className="mt-3 font-display text-4xl leading-none font-bold sm:text-5xl">
            <ClassName
              name={info?.name ?? character.name}
              wowClass={character.wow_class}
              characterId={character.id}
              hasLink={false}
            />
          </h1>
          <p className="mt-2 text-soft">
            {[
              info && `Nivel ${info.level}`,
              info?.race,
              spec,
              CLASSES[character.wow_class].label,
            ]
              .filter(Boolean)
              .join(' ')}
            {info?.guild && `, <${info.guild}>`}
          </p>
          {owner && <p className="text-muted">Lo lleva {owner.name}</p>}
          {info && (
            <p className="mt-1 flex flex-wrap gap-x-5">
              {profileLinks(info).map(({ label, url }) => (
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
            </p>
          )}
        </div>
        {sheet && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {sheet.updated_at && (
              <span className="text-muted">
                Actualizado el {formatWhen(sheet.updated_at, meta.timezone)}
              </span>
            )}
            <Button
              disabled={busy}
              onClick={() => void run(async () => setSheet(await api.refreshSheet(characterId)))}
            >
              {busy ? 'Actualizando…' : 'Actualizar'}
            </Button>
          </div>
        )}
      </header>

      {!meta.has_sheets && <p className="text-soft">Las fichas no están activadas en esta web.</p>}
      {canLoad && !sheet && !loadError && (
        <p className="text-muted">Preguntando a Blizzard. La primera vez tarda unos segundos…</p>
      )}
      <ErrorText>{loadError ?? error ?? (sheet?.error ? explain(sheet.error) : null)}</ErrorText>
      {sheet?.error && info && <p className="text-soft">Esto es lo último que teníamos.</p>}

      {info && (
        <>
          <Gear data={info} portrait={sheet.portrait} />
          <section className={panel}>
            <h2 className={`${heading} mb-4`}>Stats</h2>
            <Stats data={info} wowClass={character.wow_class} />
          </section>
          <section className={panel}>
            <h2 className={`${heading} mb-4`}>Talentos</h2>
            <TalentTrees data={info} />
          </section>
          <p className="text-muted">
            Blizzard actualiza estos datos cuando el personaje se desconecta del juego.
          </p>
        </>
      )}
    </>
  )
}

function Gear({ data, portrait }: { data: SheetData; portrait: Picture | null }) {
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
    <section className={panel}>
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <h2 className={heading}>Equipo</h2>
        {data.item_level !== null && (
          <p className="text-soft">
            Item level{' '}
            <strong className="font-display text-3xl leading-none text-ink">
              {formatItemLevel(data.item_level)}
            </strong>
          </p>
        )}
      </div>
      <div className="grid gap-x-8 gap-y-1 md:grid-cols-2 xl:grid-cols-[1fr_29rem_1fr]">
        {portrait && (
          // As tall as the closed columns, so that opening an item doesn't move the character
          <div className="flex items-center justify-center self-start py-4 md:max-xl:col-span-2 xl:order-2 xl:h-104">
            <img
              src={pictureUrl(portrait.id)}
              width={portrait.width}
              height={portrait.height}
              alt={`${data.name} con su equipo`}
              className="h-auto max-h-96 w-auto max-w-full"
            />
          </div>
        )}
        <ul className="xl:order-1">{column(LEFT_SLOTS)}</ul>
        <ul className={portrait ? 'xl:order-3' : 'xl:order-2'}>{column(RIGHT_SLOTS)}</ul>
      </div>
      <ul className="mt-1 grid gap-x-8 border-t border-line pt-3 md:grid-cols-2">
        {column(WEAPON_SLOTS)}
      </ul>
      {data.sets.some((set) => set.active_effects.length > 0) && (
        <div className="mt-3 border-t border-line pt-4">
          {data.sets
            .filter((set) => set.active_effects.length > 0)
            .map((set) => (
              <p key={set.name}>
                {set.name}{' '}
                <span className="text-soft">{set.active_effects.join(' ')}</span>
              </p>
            ))}
        </div>
      )}
    </section>
  )
}

type ItemProps = { item: SheetItem; hasLevel: boolean; isOpen: boolean; onToggle: () => void }

function Item({ item, hasLevel, isOpen, onToggle }: ItemProps) {
  const color = QUALITY_COLOR[item.quality] ?? QUALITY_COLOR.COMMON
  return (
    <li>
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={onToggle}
        className="flex min-h-14 w-full items-center gap-3 rounded py-1.5 text-left hover:bg-raised"
      >
        <span
          className="size-11 shrink-0 overflow-hidden rounded border-2 bg-ground"
          style={{ borderColor: color }}
        >
          {item.icon && <img src={item.icon} alt="" loading="lazy" className="size-full" />}
        </span>
        <span className="min-w-0 grow leading-snug">
          <span className="block font-semibold wrap-break-word" style={{ color }}>
            {item.name}
          </span>
          {item.enchants.map((enchant) => (
            <span key={enchant} className="block text-sm text-soft">
              {enchant}
            </span>
          ))}
          {lacksEnchant(item) && <span className="block text-sm text-danger">Sin encantar</span>}
        </span>
        {/* All of them or none */}
        {hasLevel && !isCosmetic(item.slot) && (
          <span className="shrink-0 pr-2 text-soft tabular-nums">{item.level}</span>
        )}
      </button>
      {isOpen && (
        <div className="mb-2 ml-14 text-soft">
          <p className="text-muted">
            {SLOT_LABEL[item.slot] ?? item.slot}
            {item.kind && item.kind !== SLOT_LABEL[item.slot] && `, ${item.kind}`}
          </p>
          {item.stats.map((stat) => (
            <p key={stat}>{stat}</p>
          ))}
          {item.effects.map((effect) => (
            <p key={effect} className="text-ink">
              {effect}
            </p>
          ))}
        </div>
      )}
    </li>
  )
}

function Stats({ data, wowClass }: { data: SheetData; wowClass: Parameters<typeof statGroups>[1] }) {
  const main = [
    { label: 'Health', value: data.stats.health },
    { label: data.power_name, value: data.stats.power },
  ].filter(({ label, value }) => label && value !== undefined)
  if (main.length === 0) return <p className="text-soft">Blizzard no los ha dado.</p>
  return (
    <>
      <dl className="mb-5 flex gap-10">
        {main.map(({ label, value }) => (
          <div key={label} className="flex flex-col-reverse">
            <dt className="text-muted">{label}</dt>
            <dd className="font-display text-4xl leading-none font-semibold">{formatNumber(value)}</dd>
          </div>
        ))}
      </dl>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(13rem,1fr))] gap-x-10 gap-y-6 rounded border border-edge p-5">
        {statGroups(data, wowClass).map((group) => (
          <div key={group.title}>
            <h3 className="mb-1 font-semibold">{group.title}</h3>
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
    </>
  )
}
