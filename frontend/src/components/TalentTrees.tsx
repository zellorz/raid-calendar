import { useEffect, useState } from 'react'
import { iconUrl } from '../lib/api'
import type { SheetData, TalentTree } from '../lib/types'
import { tooltipBox, useTooltip } from '../lib/useTooltip'

type TreeTalent = {
  id: number
  name: string
  row: number
  column: number
  max: number
  icon: string
  needs: number[] | null // row and column of the talent it depends on
  header: string[][] // cost and range, cast time and cooldown; empty when it is passive
  texts: string[] // what it does at each rank, or a single one
}
type ClassTrees = { wowClass: string; name: string; talents: TreeTalent[] }[]
type Learned = Map<number, TalentTree['talents'][number]>

// Blizzard only says which talents someone has. Their place in the tree comes from here
const loadTrees = () =>
  import('../data/talents.json').then((file) =>
    Object.entries(file.default).map(
      ([wowClass, trees]) => trees.map((tree) => ({ wowClass, ...tree })) as ClassTrees,
    ),
  )

/** The three talent trees of a class, like in the game, with the points of each build. */
export default function TalentTrees({ data }: { data: SheetData }) {
  const [classes, setClasses] = useState<ClassTrees[]>([])
  // Blizzard doesn't name them, but they come in the same order as in the game
  const builds = data.builds
    .map((build, index) => ({ ...build, name: index === 0 ? 'Primaria' : 'Secundaria' }))
    .filter((build) => build.trees.length > 0)
  const [selected, setSelected] = useState(() => builds.findIndex((build) => build.is_active))

  useEffect(() => {
    let isCurrent = true
    loadTrees().then(
      (loaded) => isCurrent && setClasses(loaded),
      () => {}, // the page was opened before an update: there is a notice to reload
    )
    return () => {
      isCurrent = false
    }
  }, [])

  const build = builds[selected] ?? builds[0]
  if (!build) return <p className="text-soft">Blizzard no los ha dado.</p>
  const learned: Learned = new Map(
    build.trees.flatMap((tree) => tree.talents.map((talent) => [talent.id, talent])),
  )
  // By talent and not by the class written in the app, which could be wrong
  const trees = classes.find((candidate) =>
    candidate.some((tree) => tree.talents.some((talent) => learned.has(talent.id))),
  )
  const known = new Set(trees?.flatMap((tree) => tree.talents.map((talent) => talent.id)))
  const unknown = trees ? [...learned.values()].filter((talent) => !known.has(talent.id)) : []

  return (
    <>
      {builds.length > 1 && (
        <div className="mb-4 flex flex-wrap gap-2">
          {builds.map((option, index) => (
            <button
              key={index}
              type="button"
              aria-pressed={option === build}
              onClick={() => setSelected(index)}
              className={`min-h-11 rounded border px-4 ${option === build ? 'border-accent font-semibold' : 'border-edge text-soft hover:bg-raised'}`}
            >
              {option.name}
              {option.is_active && ' (en uso)'}:{' '}
              <span className="tabular-nums">
                {option.trees.map((tree) => `${tree.name} ${tree.points}`).join(', ')}
              </span>
            </button>
          ))}
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-3">
        {trees?.map((tree) => (
          <Tree key={tree.name} {...tree} learned={learned} />
        ))}
      </div>
      {unknown.length > 0 && (
        <p className="mt-4 text-soft">
          También: {unknown.map((talent) => `${talent.name} ${talent.rank}`).join(', ')}
        </p>
      )}
    </>
  )
}

// The icon that the game gives to each tree
const TREE_ICONS: Record<string, string> = {
  'druid Balance': 'spell_nature_starfall',
  'druid Feral Combat': 'ability_racial_bearform',
  'druid Restoration': 'spell_nature_healingtouch',
  'hunter Beast Mastery': 'ability_hunter_beasttaming',
  'hunter Marksmanship': 'ability_marksmanship',
  'hunter Survival': 'ability_hunter_swiftstrike',
  'mage Arcane': 'spell_holy_magicalsentry',
  'mage Fire': 'spell_fire_firebolt02',
  'mage Frost': 'spell_frost_frostbolt02',
  'paladin Holy': 'spell_holy_holybolt',
  'paladin Protection': 'spell_holy_devotionaura',
  'paladin Retribution': 'spell_holy_auraoflight',
  'priest Discipline': 'spell_holy_wordfortitude',
  'priest Holy': 'spell_holy_holybolt',
  'priest Shadow': 'spell_shadow_shadowwordpain',
  'rogue Assassination': 'ability_rogue_eviscerate',
  'rogue Combat': 'ability_backstab',
  'rogue Subtlety': 'ability_stealth',
  'shaman Elemental': 'spell_nature_lightning',
  'shaman Enhancement': 'spell_nature_lightningshield',
  'shaman Restoration': 'spell_nature_magicimmunity',
  'warlock Affliction': 'spell_shadow_deathcoil',
  'warlock Demonology': 'spell_shadow_metamorphosis',
  'warlock Destruction': 'spell_shadow_rainoffire',
  'warrior Arms': 'ability_rogue_eviscerate',
  'warrior Fury': 'ability_warrior_innerrage',
  'warrior Protection': 'ability_warrior_defensivestance',
}

const CELL = 56 // px
const GOLD = 'text-[#ffd34d]' // descriptions, like in the game

/** Gold when it is complete and green when there are points left, as in the game. */
const borderColor = (rank: number, max: number) =>
  rank === max ? 'border-accent' : rank > 0 ? 'border-[#3ddc3d]' : 'border-edge'

type TreeProps = ClassTrees[number] & { learned: Learned }

function Tree({ wowClass, name, talents, learned }: TreeProps) {
  const tooltip = useTooltip<number>()
  const rows = Math.max(...talents.map((talent) => talent.row)) + 1
  const points = talents.reduce((sum, talent) => sum + (learned.get(talent.id)?.rank ?? 0), 0)
  const chosen = talents.find((talent) => talent.id === tooltip.open)
  const middle = (position: number) => position * CELL + CELL / 2

  return (
    <section
      className="rounded border border-edge bg-ground bg-cover bg-center p-4"
      style={{
        backgroundImage: `url(/talents/${wowClass}-${name.split(' ')[0].toLowerCase()}.webp)`,
      }}
    >
      <h3 className="-mx-4 -mt-4 mb-4 flex items-center justify-center gap-3.5 rounded-t border-b border-white/15 bg-linear-to-b from-black/65 to-black/30 px-4 py-3">
        <span className="relative shrink-0">
          <img
            src={iconUrl(TREE_ICONS[`${wowClass} ${name}`])}
            alt=""
            className={`size-13 rounded-full border-2 ${points > 0 ? 'border-accent' : 'border-edge grayscale'}`}
          />
          <span className="absolute -right-1.5 -bottom-1 min-w-6 rounded border border-white/20 bg-ground px-1 text-center text-sm font-semibold tabular-nums">
            {points}
          </span>
        </span>
        <span
          className={`font-display text-2xl leading-none font-semibold [text-shadow:0_1px_3px_#000] ${points > 0 ? '' : 'text-soft'}`}
        >
          {name}
        </span>
      </h3>
      <div className="relative mx-auto" style={{ width: CELL * 4, height: CELL * rows }}>
        <svg className="absolute inset-0 size-full" aria-hidden="true">
          {talents.map(
            (talent) =>
              talent.needs && (
                <line
                  key={talent.id}
                  x1={middle(talent.needs[1])}
                  y1={middle(talent.needs[0])}
                  x2={middle(talent.column)}
                  y2={middle(talent.row)}
                  strokeWidth="3"
                  className={learned.has(talent.id) ? 'stroke-accent' : 'stroke-edge'}
                />
              ),
          )}
        </svg>
        {talents.map((talent) => {
          const rank = learned.get(talent.id)?.rank ?? 0
          const border = borderColor(rank, talent.max)
          return (
            <button
              key={talent.id}
              type="button"
              aria-label={`${talent.name}, ${rank} de ${talent.max}`}
              {...tooltip.trigger(talent.id)}
              className={`absolute size-11 rounded border-2 bg-panel ${border} ${tooltip.open === talent.id ? 'outline-2 outline-offset-2 outline-ink' : ''}`}
              style={{ left: talent.column * CELL + 6, top: talent.row * CELL + 6 }}
            >
              <img
                src={iconUrl(talent.icon)}
                alt=""
                loading="lazy"
                className={`size-full rounded-xs ${rank > 0 ? '' : 'opacity-35 grayscale'}`}
              />
              {rank > 0 && (
                <span className="absolute -right-1.5 -bottom-1.5 rounded bg-ground px-1 text-xs font-semibold tabular-nums">
                  {rank}/{talent.max}
                </span>
              )}
            </button>
          )
        })}
        {chosen && (
          // Under the talent or over it, wherever there is more tree left to cover
          <div
            data-tooltip
            onClick={tooltip.close}
            className={`${tooltipBox} left-1/2 w-72 -translate-x-1/2 ${borderColor(learned.get(chosen.id)?.rank ?? 0, chosen.max)}`}
            style={
              chosen.row < (rows - 1) / 2
                ? { top: (chosen.row + 1) * CELL + 2 }
                : { bottom: (rows - chosen.row) * CELL + 2 }
            }
          >
            <TalentText talent={chosen} learned={learned.get(chosen.id)} />
          </div>
        )}
      </div>
    </section>
  )
}

type TalentTextProps = { talent: TreeTalent; learned?: TalentTree['talents'][number] }

function TalentText({ talent, learned }: TalentTextProps) {
  const rank = learned?.rank ?? 0
  const at = (points: number) => talent.texts[points - 1] ?? talent.texts[0]
  return (
    <>
      <p className="text-lg leading-tight font-semibold">{talent.name}</p>
      <p className={rank > 0 ? '' : 'text-muted'}>
        Rank {rank}/{talent.max}
      </p>
      {talent.header.length === 0 && <p className="text-muted">Passive</p>}
      {talent.header.map(([left, right], index) => (
        <p key={index} className="flex justify-between gap-4">
          <span>{left}</span>
          <span>{right}</span>
        </p>
      ))}
      {/* Blizzard's text has the numbers of this character. Without points, it is what it would do */}
      <p className={`mt-1.5 leading-snug whitespace-pre-line ${GOLD}`}>
        {learned?.description ?? at(1)}
      </p>
      {rank > 0 && rank < talent.max && (
        <>
          <p className="mt-2">Next rank:</p>
          <p className={`leading-snug whitespace-pre-line ${GOLD}`}>{at(rank + 1)}</p>
        </>
      )}
    </>
  )
}
