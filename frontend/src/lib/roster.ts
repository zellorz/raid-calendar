import { formatFight, isOver } from './dates'
import type { People } from './context'
import type { BossLog, Character, Instance, InstanceSlug, Player, Raid, Role, Save, SheetSummary, Signup, Spot, Status, WowClass } from './types'

export const ROLES: Role[] = ['tank', 'healer', 'dps', 'flex']
export const ROLE_LABEL: Record<Role, string> = {
  tank: 'Tank',
  healer: 'Healer',
  dps: 'DPS',
  flex: 'Flex',
}
export const ROLE_PLURAL: Record<Role, string> = {
  tank: 'Tanks',
  healer: 'Healers',
  dps: 'DPS',
  flex: 'Flex',
}

// The usual WoW class colors; shaman is lighter so it can be read on a dark background
export const CLASSES: Record<WowClass, { label: string; color: string }> = {
  warrior: { label: 'Warrior', color: '#c69b6d' },
  paladin: { label: 'Paladin', color: '#f48cba' },
  hunter: { label: 'Hunter', color: '#aad372' },
  rogue: { label: 'Rogue', color: '#fff468' },
  priest: { label: 'Priest', color: '#ffffff' },
  shaman: { label: 'Shaman', color: '#5aa7f5' },
  mage: { label: 'Mage', color: '#3fc7eb' },
  warlock: { label: 'Warlock', color: '#a3a4f3' },
  druid: { label: 'Druid', color: '#ff8c2b' },
}

export const INSTANCE_BG: Record<InstanceSlug, string> = {
  barrow_deeps: 'bg-barrow',
  hyjal_summit: 'bg-hyjal',
  onyxias_lair: 'bg-onyxia',
}
export const INSTANCE_TEXT: Record<InstanceSlug, string> = {
  barrow_deeps: 'text-barrow',
  hyjal_summit: 'text-hyjal',
  onyxias_lair: 'text-onyxia',
}

// For the dates that are not winning. Solid, because there can be a picture behind
export const INSTANCE_TINT: Record<InstanceSlug, string> = {
  barrow_deeps: 'bg-[color-mix(in_oklab,var(--color-barrow)_18%,var(--color-panel))]',
  hyjal_summit: 'bg-[color-mix(in_oklab,var(--color-hyjal)_18%,var(--color-panel))]',
  onyxias_lair: 'bg-[color-mix(in_oklab,var(--color-onyxia)_18%,var(--color-panel))]',
}
export const INSTANCE_BORDER: Record<InstanceSlug, string> = {
  barrow_deeps: 'border-barrow',
  hyjal_summit: 'border-hyjal',
  onyxias_lair: 'border-onyxia',
}

export const MAX_LEVEL = 60

export const activeCharacters = (player: Player) => player.characters.filter((c) => !c.is_archived)

/** Without any news from Blizzard we don't know it, so we trust people. */
export const levelOf = (character: Character, sheets: Map<number, SheetSummary>) =>
  sheets.get(character.id)?.level ?? character.level ?? MAX_LEVEL

/** The ones to bring to a raid: level 60. */
export const raidCharacters = (player: Player, sheets: Map<number, SheetSummary>) =>
  activeCharacters(player).filter((c) => levelOf(c, sheets) >= MAX_LEVEL)

/** The one that this person has chosen or, until then, the first one of level 60. The admin can give
 * two to someone. */
export function mainsOf(player: Player, sheets: Map<number, SheetSummary>): Character[] {
  const characters = activeCharacters(player)
  const chosen = characters.filter((c) => c.is_main)
  if (chosen.length > 0) return chosen
  const first = characters.find((c) => (sheets.get(c.id)?.level ?? c.level ?? 0) >= MAX_LEVEL)
  return first ? [first] : characters.slice(0, 1)
}

export function allCharacters({ players, free }: People): Map<number, Character> {
  return new Map([...players.flatMap((player) => player.characters), ...free].map((c) => [c.id, c]))
}

export type Member = {
  key: string
  name: string
  wowClass?: WowClass | null
  playerId?: number
  characterId?: number
  note?: string // next to the name, in a popup
  guestId?: number // without any of the three, it is someone who only answered in Discord
}

export type RoleGroup = { role: Role | null; members: Member[] }

export const groupLabel = (role: Role | null) => (role ? ROLE_PLURAL[role] : 'Sin rol')

const keyOf = (signup: Signup) =>
  signup.player_id ? `p${signup.player_id}` : `c${signup.character_id}`

const GOING: Status[] = ['yes', 'late']
const MAIN_ROLES: (Role | null)[] = ['tank', 'healer', 'dps'] // these show even with nobody

/** Group the people who said yes, plus the guests, by role. */
export function getRoster(raid: Raid, people: People) {
  const characters = allCharacters(people)
  const membersOf = (
    matches: (entry: { role: Role | null }) => boolean,
    statuses: Status[] = GOING,
  ): Member[] => [
    ...raid.signups
      .filter((signup) => statuses.includes(signup.status) && matches(signup))
      .map((signup) => {
        const character = characters.get(signup.character_id ?? 0)
        return {
          key: keyOf(signup),
          // Whoever is not coming does it with no character
          name: character?.name ?? people.players.find((p) => p.id === signup.player_id)?.name ?? '?',
          wowClass: character?.wow_class,
          playerId: signup.player_id ?? undefined,
          characterId: signup.character_id ?? undefined,
        }
      }),
    // A guest always comes: whoever adds one already knows
    ...raid.guests
      .filter((guest) => statuses.includes('yes') && matches(guest))
      .map((guest) => ({
        key: `g${guest.id}`,
        name: guest.name,
        wowClass: guest.wow_class,
        guestId: guest.id,
      })),
    ...raid.discord_answers
      .filter((answer) => statuses.includes(answer.status) && matches(answer))
      .map((answer) => ({ key: `d${answer.name}`, name: answer.name, wowClass: answer.wow_class })),
  ]
  // The last group is for guests imported from a log that didn't say their role
  const groups: RoleGroup[] = [...ROLES, null].map((role) => {
    const members = membersOf((entry) => entry.role === role)
    return { role, members }
  })
  return {
    groups: groups.filter((group) => group.members.length > 0 || MAIN_ROLES.includes(group.role)),
    count: groups.reduce((total, group) => total + group.members.length, 0),
    maybe: membersOf(() => true, ['maybe', 'bench']),
    absent: membersOf(() => true, ['no']),
  }
}

export type PlaceEntry = {
  key: string
  position: number // from the first one who answered
  name: string // the nick: a character is only a forecast until there is a log
  characterName?: string
  wowClass?: WowClass | null
  characterId?: number
  playerId?: number
  guestId?: number // without any of the two, it is someone who only answered in Discord
  isOdd: boolean
}

/** A proposal like Raid-Helper shows it: who takes each place, and the ones with another answer. */
export function getPlaces(raid: Raid, people: People) {
  const characters = allCharacters(people)
  const everyone = [
    ...raid.signups.map((signup) => {
      const character = characters.get(signup.character_id ?? 0)
      return {
        ...signup,
        key: keyOf(signup),
        name:
          people.players.find((player) => player.id === signup.player_id)?.name ??
          character?.name ??
          '?',
        characterName: character?.name,
        wowClass: character?.wow_class,
        characterId: character?.id,
        playerId: signup.player_id ?? undefined,
        isOdd: signup.is_odd,
      }
    }),
    ...raid.guests.map((guest) => ({
      ...guest,
      status: 'yes' as const,
      key: `g${guest.id}`,
      wowClass: guest.wow_class,
      guestId: guest.id,
      isOdd: false,
    })),
    ...raid.discord_answers.map((answer) => ({
      ...answer,
      key: `d${answer.name}`,
      wowClass: answer.wow_class,
      isOdd: false,
    })),
  ]
    .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.key.localeCompare(b.key))
    .map((entry, index) => ({ ...entry, position: index + 1 }))
  const take = (matches: (entry: (typeof everyone)[number]) => boolean): PlaceEntry[] =>
    everyone.filter(matches)
  const inSpot = (spot: Spot) =>
    take((entry) => entry.status === 'yes' && (entry.spot ?? 'melee') === spot)
  const withStatus = (status: Status) => take((entry) => entry.status === status)
  return {
    spots: {
      tank: inSpot('tank'),
      melee: inSpot('melee'),
      ranged: inSpot('ranged'),
      healer: inSpot('healer'),
    },
    others: {
      bench: withStatus('bench'),
      late: withStatus('late'),
      maybe: withStatus('maybe'),
      no: withStatus('no'),
    },
    count: everyone.filter((entry) => GOING.includes(entry.status)).length,
  }
}

export const findSave = (saves: Save[], characterId: number, instance: InstanceSlug) =>
  saves.find((save) => save.character_id === characterId && save.instance === instance)

// Onyxia has a single boss, so a count would say nothing
export const saveLabel = (bosses: number, instance: Instance) =>
  instance.bosses.length === 1 ? 'Hecha' : `${bosses}/${instance.bosses.length}`

/** Bosses dead so far, counting the earlier parts of the same raid. */
export const deadBosses = (raid: Raid) => new Set([...raid.earlier_kills, ...raid.kills])

/** The kill of the night that beat more groups of the world, if the log says it. */
export const fastestKill = (raid: Raid): BossLog | undefined =>
  raid.boss_logs
    .filter((log) => log.kill_seconds !== null && log.speed_percent !== null)
    .sort((a, b) => b.speed_percent! - a.speed_percent!)[0]

/** Before that, a raid is only a date to vote for. */
export const wasDone = (raid: Raid) =>
  raid.kills.length > 0 || raid.log_urls.length > 0 || raid.loot.length > 0

/** Still to come. After that, its page is to complete it by hand. */
export const isProposal = (raid: Raid) =>
  !wasDone(raid) && !raid.was_skipped && !isOver(raid.starts_at)

/** A date to vote for, still to come, that this person has not answered. */
export const needsAnswer = (raid: Raid, me: Player, sheets: Map<number, SheetSummary>) =>
  !wasDone(raid) &&
  !raid.was_skipped &&
  !isOver(raid.starts_at) &&
  raidCharacters(me, sheets).length > 0 &&
  !raid.signups.some((signup) => signup.player_id === me.id)

/** How a raid looks among the others of its week: done, winning, or only one more date. */
export function raidLook(raid: Raid, isBest: boolean): string {
  if (wasDone(raid)) return 'bg-raised hover:brightness-120'
  if (isOver(raid.starts_at)) return 'border border-dashed border-edge text-muted hover:bg-raised'
  return isBest
    ? `${INSTANCE_BG[raid.instance]} text-ground hover:brightness-110`
    : `${INSTANCE_TINT[raid.instance]} text-ink hover:brightness-130`
}

/** A save matters only when it comes from another raid, not from this one or its earlier parts. */
export const hasOtherSave = (raid: Raid, saves: Save[], character: Character) =>
  raid.kills.length === 0 &&
  !raid.earlier_character_ids.includes(character.id) &&
  findSave(saves, character.id, raid.instance) !== undefined

/** IDs of the dates with more people, among the ones still to come. A tie goes to the one with
 * more "maybe", and then to the one with fewer "no". */
export function bestOptions(raids: Raid[], people: People): Set<number> {
  const votes = raids
    .filter((raid) => !isOver(raid.starts_at) && !wasDone(raid) && !raid.was_skipped)
    .map((raid) => {
      const { count, maybe, absent } = getRoster(raid, people)
      return { id: raid.id, points: count * 10_000 + maybe.length * 100 - absent.length }
    })
  const most = Math.max(...votes.map((vote) => vote.points))
  const best = votes.filter((vote) => vote.points === most)
  // With all the same, nobody is winning. With only one date there is nothing to choose
  const isDecided = votes.length === 1 || (most > 0 && best.length < votes.length)
  return new Set(isDecided ? best.map((vote) => vote.id) : [])
}

export const raidTitle = (raid: Raid, instance: Instance) =>
  raid.part > 1 ? `${instance.name}, parte ${raid.part}` : instance.name

/** "28": the parse of Warcraft Logs, which rounds down so that 99.9 is not a 100. */
export const parseText = (percent: number | null) =>
  percent === null ? 'Sin parse' : `Parse ${Math.floor(percent)}`

// The colors of Warcraft Logs. Gray, blue and purple are a bit lighter, to be readable here
const PARSE_COLORS: [number, string][] = [
  [100, '#e5cc80'],
  [99, '#e268a8'],
  [95, '#ff8000'],
  [75, '#bd63f7'],
  [50, '#4a96ff'],
  [25, '#1eff00'],
  [0, '#9b9b9b'],
]

export const parseColor = (percent: number | null) =>
  PARSE_COLORS.find(([from]) => Math.floor(percent ?? 0) >= from)![1]

export const unitOf = (role: Role) => (role === 'healer' ? 'HPS' : 'DPS')

export const wipesText = (wipes: number) => (wipes === 1 ? '1 wipe' : `${wipes} wipes`)

/** "4:12, a la primera", "5:40, 2 wipes" or "5 wipes, mejor intento al 18 %". */
export function bossLogText(log: Omit<BossLog, 'deaths' | 'speed_percent'>): string {
  if (log.kill_seconds !== null) {
    return `${formatFight(log.kill_seconds)}, ${log.wipes ? wipesText(log.wipes) : 'a la primera'}`
  }
  const best = log.best_percent === null ? '' : `, mejor intento al ${Math.ceil(log.best_percent)}\u00a0%`
  return `${wipesText(log.wipes)}${best}`
}
