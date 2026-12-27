import { raidCharacters } from './roster'
import type { Character, Player, SheetSummary, Spot, Status, WowClass } from './types'

/** Where someone goes in a raid. The words and the order are the ones of Raid-Helper. */
export const SPOTS: Spot[] = ['tank', 'melee', 'ranged', 'healer']
export const SPOT_LABEL: Record<Spot, string> = {
  tank: 'Tank',
  melee: 'Melee',
  ranged: 'Ranged',
  healer: 'Healer',
}

export type OtherStatus = Exclude<Status, 'yes'>
export const OTHERS: OtherStatus[] = ['bench', 'late', 'maybe', 'no']
export const OTHER_LABEL: Record<OtherStatus, string> = {
  bench: 'Bench',
  late: 'Late',
  maybe: 'Tentative',
  no: 'Absence',
}

/** The same as in the server, which has the last word (models/specs.py). */
const CLASS_SPOTS: Record<WowClass, Spot[]> = {
  warrior: ['tank', 'melee'],
  paladin: ['tank', 'melee', 'healer'],
  druid: ['tank', 'melee', 'ranged', 'healer'],
  shaman: ['melee', 'ranged', 'healer'],
  priest: ['ranged', 'healer'],
  rogue: ['melee'],
  hunter: ['ranged', 'melee'],
  mage: ['ranged'],
  warlock: ['ranged'],
}

/** The characters of level 60 that can go there. */
export const charactersFor = (
  player: Player,
  spot: Spot,
  sheets: Map<number, SheetSummary>,
): Character[] =>
  raidCharacters(player, sheets).filter((c) => CLASS_SPOTS[c.wow_class].includes(spot))
