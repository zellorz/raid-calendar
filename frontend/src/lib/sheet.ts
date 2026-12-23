import type { Site } from '../components/SiteLink'
import type { SheetData, TalentTree, WowClass } from './types'

// Same places as in the game: armor at both sides of the character, weapons below
export const LEFT_SLOTS = ['HEAD', 'NECK', 'SHOULDER', 'BACK', 'CHEST', 'SHIRT', 'TABARD', 'WRIST']
export const RIGHT_SLOTS = [
  'HANDS',
  'WAIST',
  'LEGS',
  'FEET',
  'FINGER_1',
  'FINGER_2',
  'TRINKET_1',
  'TRINKET_2',
]
export const WEAPON_SLOTS = ['MAIN_HAND', 'OFF_HAND', 'RANGED']

// In one column, these are the last ones
export const OPEN_UPWARDS = ['FINGER_2', 'TRINKET_1', 'TRINKET_2', ...WEAPON_SLOTS]

export const SLOT_LABEL: Record<string, string> = {
  HEAD: 'Head',
  NECK: 'Neck',
  SHOULDER: 'Shoulder',
  BACK: 'Back',
  CHEST: 'Chest',
  SHIRT: 'Shirt',
  TABARD: 'Tabard',
  WRIST: 'Wrist',
  HANDS: 'Hands',
  WAIST: 'Waist',
  LEGS: 'Legs',
  FEET: 'Feet',
  FINGER_1: 'Ring',
  FINGER_2: 'Ring',
  TRINKET_1: 'Trinket',
  TRINKET_2: 'Trinket',
  MAIN_HAND: 'Main Hand',
  OFF_HAND: 'Off Hand',
  RANGED: 'Ranged',
}
/** They are only for looks, so their level says nothing. */
export const isCosmetic = (slot: string) => slot === 'SHIRT' || slot === 'TABARD'

// Everyone can enchant these. Others depend on the class or on hard to get recipes
const ENCHANTABLE = ['BACK', 'CHEST', 'WRIST', 'HANDS', 'FEET', 'MAIN_HAND']
export const lacksEnchant = (item: { slot: string; enchants: string[] }) =>
  ENCHANTABLE.includes(item.slot) && item.enchants.length === 0

// The item colors of the game, a bit lighter so they can be read on a dark background
export const QUALITY_COLOR: Record<string, string> = {
  POOR: '#a9adb4',
  COMMON: '#ffffff',
  UNCOMMON: '#3ddc3d',
  RARE: '#5b9dff',
  EPIC: '#c583ff',
  LEGENDARY: '#ff9a3c',
  ARTIFACT: '#e6cc80',
  HEIRLOOM: '#4fd0ff',
}

// We keep the names of Warcraft Logs, and Raider.IO has its own for these two
const RAIDER_IO_RULESET: Record<string, string> = { roleplay: 'rp', 'roleplay-pvp': 'pvp-rp' }

/** The pages of a character in other places. They need the full name. */
export function profileLinks(data: SheetData): Site[] {
  const slug = data.name.toLowerCase().replaceAll(' ', '-')
  const armory = 'https://worldofwarcraft.blizzard.com/en-gb/forever/eu/armory/character/'
  const links = [
    {
      label: 'Armory',
      url: armory + encodeURIComponent(slug),
      logo: '/logos/armory.png',
      color: '#6cc3dd',
    },
  ]
  if (data.ruleset) {
    const logs = `https://forever.warcraftlogs.com/character/eu/${data.ruleset}/`
    const raiderIo = `https://forever.raiderio.com/characters/eu/${RAIDER_IO_RULESET[data.ruleset] ?? data.ruleset}/`
    const name = encodeURIComponent(data.name)
    links.push(
      { label: 'Warcraft| Logs', url: logs + name, logo: '/logos/warcraftlogs.png', color: '#3fb8ee' },
      { label: 'Raider|.IO', url: raiderIo + name, logo: '/logos/raiderio.png', color: '#ffb340' },
    )
  }
  return links
}

type StatRow = { label: string; value: string }
type StatGroup = { title: string; rows: StatRow[] }

const number = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 0, useGrouping: 'always' })
const percent = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 })

const SPELL: [string, string][] = [
  ['spell_power', 'Spell Power'],
  ['spell_healing', 'Healing Power'],
  ['spell_hit', 'Hit %'],
  ['spell_crit', 'Crit %'],
  ['spell_haste', 'Haste %'],
  ['mana_regen', 'Mana per 5 s'],
  ['mana_regen_combat', 'Mana per 5 s, casting'],
]
const MELEE: [string, string][] = [
  ['attack_power', 'Attack Power'],
  ['melee_hit', 'Hit %'],
  ['melee_crit', 'Crit %'],
  ['melee_haste', 'Haste %'],
]
const RANGED: [string, string][] = [
  ['ranged_attack_power', 'Attack Power'],
  ['ranged_hit', 'Hit %'],
  ['ranged_crit', 'Crit %'],
  ['ranged_haste', 'Haste %'],
]
const ATTRIBUTES: [string, string][] = [
  ['strength', 'Strength'],
  ['agility', 'Agility'],
  ['stamina', 'Stamina'],
  ['intellect', 'Intellect'],
  ['spirit', 'Spirit'],
]
const DEFENSE: [string, string][] = [
  ['armor', 'Armor'],
  ['defense', 'Defense'],
  ['dodge', 'Dodge %'],
  ['parry', 'Parry %'],
  ['block', 'Block %'],
]
// With the color of each school of magic
export const RESISTANCES = [
  { key: 'fire_resistance', label: 'Fire', color: '#ff8b5c' },
  { key: 'frost_resistance', label: 'Frost', color: '#7fd4ff' },
  { key: 'nature_resistance', label: 'Nature', color: '#7fd87a' },
  { key: 'shadow_resistance', label: 'Shadow', color: '#b79cff' },
  { key: 'arcane_resistance', label: 'Arcane', color: '#f0a0e8' },
]

// Nobody cares about the Attack Power of a mage
const CASTERS: WowClass[] = ['mage', 'priest', 'warlock']
const HYBRIDS: WowClass[] = ['druid', 'paladin', 'shaman']

const isZero = (data: SheetData, key: string) => data.stats[key] === 0

const toRow = (data: SheetData, [key, label]: [string, string]): StatRow =>
  label.endsWith(' %')
    ? { label: label.slice(0, -2), value: `${percent.format(data.stats[key])} %` }
    : { label, value: number.format(data.stats[key]) }

export function statGroups(data: SheetData, wowClass: WowClass): StatGroup[] {
  const group = (title: string, stats: [string, string][]): StatGroup => ({
    title,
    rows: stats
      .filter(([key]) => key in data.stats)
      // Haste and the ways to avoid hits are zero for many classes
      .filter(([key, label]) => !isZero(data, key) || !/Haste|Dodge|Parry|Block/.test(label))
      .map((stat) => toRow(data, stat)),
  })
  const isCaster = CASTERS.includes(wowClass)
  return [
    ...(isCaster || HYBRIDS.includes(wowClass) ? [group('Spell', SPELL)] : []),
    ...(wowClass === 'hunter' ? [group('Ranged', RANGED)] : []),
    ...(isCaster ? [] : [group('Melee', MELEE)]),
    group('Attributes', ATTRIBUTES),
    group('Defense', DEFENSE),
  ].filter(({ rows }) => rows.length > 0)
}

export const formatNumber = (value: number) => number.format(value)
export const formatItemLevel = (level: number) => percent.format(level)

/** The tree with most points gives the build its name. */
export const mainTree = (trees: TalentTree[]) =>
  trees.reduce<TalentTree | undefined>((best, tree) => (best && best.points >= tree.points ? best : tree), undefined)

export function mainSpec(data: SheetData): string | undefined {
  const build = data.builds.find((candidate) => candidate.is_active)
  return build && mainTree(build.trees)?.name
}

const HEALING_SPECS = ['Holy', 'Discipline', 'Restoration']
const SPELL_SPECS = ['Balance', 'Elemental']

/** The three numbers that each spec looks at first. */
export function keyStats(data: SheetData, wowClass: WowClass): StatRow[] {
  const spec = mainSpec(data) ?? ''
  const pick = (stats: [string, string][], keys: string[]) =>
    stats.filter(([key]) => keys.includes(key) && key in data.stats).map((stat) => toRow(data, stat))

  if (spec === 'Protection') return pick(DEFENSE, ['armor', 'defense', 'dodge'])
  if (HEALING_SPECS.includes(spec)) return pick(SPELL, ['spell_healing', 'spell_crit', 'mana_regen'])
  if (CASTERS.includes(wowClass) || SPELL_SPECS.includes(spec))
    return pick(SPELL, ['spell_power', 'spell_hit', 'spell_crit'])
  if (wowClass === 'hunter') return pick(RANGED, ['ranged_attack_power', 'ranged_hit', 'ranged_crit'])
  return pick(MELEE, ['attack_power', 'melee_hit', 'melee_crit'])
}

/** Where all that we don't tell about an item is. */
export const itemUrl = (id: number) => `https://www.wowhead.com/forever/item=${id}`
