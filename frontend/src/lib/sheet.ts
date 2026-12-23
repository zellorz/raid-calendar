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
/** Empty ones are not worth a mention: they are only for looks. */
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

/** The pages of a character in other places. They need the full name. */
export function profileLinks(data: SheetData): { label: string; url: string }[] {
  const slug = data.name.toLowerCase().replaceAll(' ', '-')
  const armory = 'https://worldofwarcraft.blizzard.com/en-gb/forever/eu/armory/character/'
  const links = [{ label: 'Armory', url: armory + encodeURIComponent(slug) }]
  if (data.ruleset) {
    const logs = `https://forever.warcraftlogs.com/character/eu/${data.ruleset}/`
    links.push({ label: 'Warcraft Logs', url: logs + encodeURIComponent(data.name) })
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
  ['mana_regen', 'Mana cada 5 s'],
  ['mana_regen_combat', 'Mana cada 5 s, casteando'],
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
const RESISTANCES: [string, string][] = [
  ['fire_resistance', 'Fire'],
  ['frost_resistance', 'Frost'],
  ['nature_resistance', 'Nature'],
  ['shadow_resistance', 'Shadow'],
  ['arcane_resistance', 'Arcane'],
]

// Nobody cares about the Attack Power of a mage
const CASTERS: WowClass[] = ['mage', 'priest', 'warlock']
const HYBRIDS: WowClass[] = ['druid', 'paladin', 'shaman']

export function statGroups(data: SheetData, wowClass: WowClass): StatGroup[] {
  const group = (title: string, stats: [string, string][]): StatGroup => ({
    title,
    rows: stats
      .filter(([key]) => key in data.stats)
      // Haste and the ways to avoid hits are zero for many classes
      .filter(([key, label]) => data.stats[key] !== 0 || !/Haste|Dodge|Parry|Block/.test(label))
      .map(([key, label]) =>
        label.endsWith(' %')
          ? { label: label.slice(0, -2), value: `${percent.format(data.stats[key])} %` }
          : { label, value: number.format(data.stats[key]) },
      ),
  })
  const isCaster = CASTERS.includes(wowClass)
  return [
    ...(isCaster || HYBRIDS.includes(wowClass) ? [group('Spell', SPELL)] : []),
    ...(wowClass === 'hunter' ? [group('Ranged', RANGED)] : []),
    ...(isCaster ? [] : [group('Melee', MELEE)]),
    group('Attributes', ATTRIBUTES),
    group('Defense', DEFENSE),
    group('Resistances', RESISTANCES),
  ].filter(({ rows }) => rows.length > 0)
}

export const formatNumber = (value: number) => number.format(value)
export const formatItemLevel = (level: number) => percent.format(level)

/** The tree with most points gives the build its name. */
export const mainTree = (trees: TalentTree[]) =>
  trees.reduce<TalentTree | undefined>((best, tree) => (best && best.points >= tree.points ? best : tree), undefined)
