// Same shapes as the Pydantic schemas of the API

export type Role = 'tank' | 'healer' | 'dps' | 'flex'
export type Status = 'yes' | 'late' | 'bench' | 'maybe' | 'no'
export type Spot = 'tank' | 'melee' | 'ranged' | 'healer'
export type InstanceSlug = 'barrow_deeps' | 'hyjal_summit' | 'onyxias_lair'
export type WowClass =
  | 'druid'
  | 'hunter'
  | 'mage'
  | 'paladin'
  | 'priest'
  | 'rogue'
  | 'shaman'
  | 'warlock'
  | 'warrior'

export type Instance = {
  slug: InstanceSlug
  name: string
  short_name: string
  size: number
  bosses: string[]
}

export type Meta = {
  timezone: string
  is_admin: boolean
  invite_word: string | null
  can_read_logs: boolean
  has_sheets: boolean
  has_logs: boolean
  has_discord: boolean
  instances: Instance[]
}

/** Without a class, the API asks Blizzard. */
export type CharacterInput = { name: string; wow_class?: WowClass; role: Role }

export type Character = Required<CharacterInput> & {
  id: number
  player_id: number | null // null: of the guild, and nobody has claimed it
  level: number | null
  in_guild: boolean
  is_archived: boolean
  is_main: boolean // chosen by hand. See mainsOf()
}

export type Player = {
  id: number
  name: string
  created_at: string
  discord_id: string | null
  characters: Character[]
}

/** The guild of the website, as Blizzard has it. */
export type Guild = {
  name: string
  founded_at: string | null
  colors: Partial<Record<'background' | 'border' | 'emblem', string>>
  emblem_id: string | null
  read_at: string
}

export type GuildPage = {
  is_configured: boolean
  guild: Guild | null
  characters: Character[] // the ones that nobody has claimed, also those who left
}

/** When someone could raid, in hours since the Wednesday of the week (see lib/schedule.ts). */
export type Schedule = {
  player_id: number
  usual: number[] | null
  week: number[] | null // it replaces the usual one
}

export type DiscordUser = { id: string; name: string }

/** Someone who only answered in Discord and we don't know who it is. */
export type DiscordAnswer = {
  name: string
  status: Status
  role: Role | null
  spot: Spot | null
  wow_class: WowClass | null
  created_at: string
}

export type Signup = {
  player_id: number | null // null: a character that nobody has claimed
  character_id: number | null
  role: Role | null
  spot: Spot | null
  is_odd: boolean // none of their characters can take that place
  status: Status
  created_at: string
}

/** Only what the person chooses. The server works out the rest. */
export type SignupInput = { status: Status; spot?: Spot; character_id?: number; role?: Role }

export type GuestInput = { name: string; role?: Role; spot?: Spot; wow_class: WowClass | null }

export type Guest = {
  id: number
  name: string
  role: Role | null
  spot: Spot
  wow_class: WowClass | null
  created_at: string
}

export type Loot = {
  id: number
  item_id: number
  item_name: string
  awarded_to: string | null
  is_offspec: boolean
  awarded_at: string
}

export type Raid = {
  id: number
  instance: InstanceSlug
  starts_at: string
  week: string
  notes: string
  created_by_id: number | null // null in the oldest raids
  log_url: string | null
  log_urls: string[]
  signups: Signup[]
  guests: Guest[]
  discord_answers: DiscordAnswer[]
  discord_url: string | null
  was_proposed: boolean // deleting it brings the proposal back
  was_skipped: boolean // nobody did it: only the admin sees it
  is_live: boolean // going on now, according to its log
  is_finished: boolean // the group will not go on this week, says the admin
  is_closed: boolean // it had a log, or the reset has come: only the admin changes it
  is_retired: boolean // not needed, because the raid was finished on another date
  kills: string[]
  boss_logs: BossLog[]
  performances: Performance[]
  boss_links: Record<string, string> // its kill, or the last try, in Warcraft Logs
  log_seconds: number | null
  deaths: number | null // in all the bosses, wipes included
  loot: Loot[]
  looks: Look[]
  part: number // 1, or more when it continues an earlier raid
  continues_id: number | null
  earlier_kills: string[]
  earlier_character_ids: number[]
}

/** How a boss went in a raid, according to its log. */
export type BossLog = {
  boss: string
  wipes: number
  kill_seconds: number | null // null: it did not die
  best_percent: number | null
  deaths: number | null // of people, wipes included
  speed_percent: number | null // how many groups of the world were slower
}

/** Damage per second, or healing for the healers. */
export type Performance = {
  character_id: number
  boss: string
  role: Role
  amount: number
  percent: number | null // the parse in Warcraft Logs
}

export type CharacterPerformance = Performance & {
  raid_id: number | null // null in a raid with other people
  url: string | null // and then, its log
  instance: InstanceSlug
  starts_at: string
}

export type InstanceProgress = {
  instance: InstanceSlug
  bosses: {
    boss: string
    kills: number
    first_raid_id: number | null
    first_killed_at: string | null
    best_seconds: number | null
    by_ourselves: boolean // only with other people
  }[]
}

export type CharacterRaids = { raids: number; bosses: number }

/** Everything we know of a boss, except how to beat it: that is in data/bosses.ts. */
export type Item = {
  id: number
  name: string
  quality: number // 0 is gray, 4 is epic
  level: number | null
  slot: string // empty if it is not worn
  kind: string
  icon: string | null
  stats: string[]
  bonuses: string[]
  effects: string[]
}

export type Boss = {
  raids: {
    raid_id: number
    starts_at: string
    is_dead: boolean
    wipes: number | null // null: there is no log
    kill_seconds: number | null
    best_percent: number | null
  }[]
  loot: (Item & {
    group: string
    awards: { awarded_to: string | null; raid_id: number; starts_at: string }[]
  })[]
  tier: string[]
}

/** Someone in a log. Without a player, they are a guest. */
export type LogMember = {
  name: string
  wow_class: WowClass | null
  role: Role | null
  player_id: number | null
  character_id: number | null // null with a player: the character is not in the web yet. Alone, it is of nobody
}

/** What a log says about a raid, before saving anything. */
/** One attempt at a boss. */
export type Pull = {
  boss: string
  started_at: string
  ended_at: string
  is_kill: boolean
  boss_percent: number | null
  fight_id: number | null // its number in the log
}

export type LogPreview = {
  pulls: Pull[]
  is_addition: boolean // added up with the other logs of the raid
  bosses: BossLog[]
  seconds: number
  members: (LogMember & { is_suggestion: boolean; is_guest: boolean })[]
  absent_character_ids: number[]
  has_roles: boolean
}

export type LogApply = {
  url: string
  pulls: Pull[]
  members: LogMember[]
  remove_character_ids: number[]
}

export type Save = {
  character_id: number
  instance: InstanceSlug
  bosses: number
  source: 'raid' | 'log' | 'manual'
  reports: string[]
}

/** A raid that some of our characters did, with the group or with anyone. */
export type Outing = {
  instance: InstanceSlug
  starts_at: string
  bosses: string[] // dead
  wipes: number | null // null without a log
  people: number
  character_ids: number[]
  reports: string[]
  raid_id: number | null // when it is a raid of the group
  is_live: boolean // going on now, according to its log
}

/** A day with something to say about it, like Christmas. */
export type SpecialDay = {
  day: string
  title: string
  message: string
  color: string
  picture_id: string | null
}

export type Week = {
  week: string
  starts_at: string
  ends_at: string
  is_current: boolean
  raids: Raid[]
  outings: Outing[]
  saves: Save[]
  previous_saves: Save[]
  log_owners: Record<string, string> // code of a log -> who recorded it
  special_days: SpecialDay[]
}

export type LootImportResult = { added: number; already_there: number; outside_raid: number }

/** A character without background. `center` is where they stand, from 0 (left) to 1 (right). */
export type Picture = { id: string; width: number; height: number; center: number }

/** How someone looked in a raid that is over. Without a picture, Blizzard didn't know them. */
export type Look = { character_id: number | null; guest_id: number | null; picture: Picture | null }

export type SheetItem = {
  slot: string
  item_id: number
  name: string
  quality: string
  kind: string
  icon: string | null
  level: number | null
  stats: string[]
  bonuses: string[]
  effects: string[]
  enchants: string[]
  item_set: { name: string; active_effects: string[] } | null
}

export type TalentTree = {
  name: string
  points: number
  talents: { id: number; name: string; rank: number; description: string }[]
}

export type SheetData = {
  name: string
  level: number
  race: string
  title: string | null
  guild: string | null
  ruleset: string | null
  item_level: number | null
  items: SheetItem[]
  builds: { is_active: boolean; trees: TalentTree[] }[]
  power_name: string
  stats: Record<string, number>
}

/** What Blizzard says about a character. With an error, the data is an older copy, or nothing. */
export type Sheet = {
  character_id: number
  data: SheetData | null
  portrait: Picture | null
  updated_at: string | null
  error: string | null
}

export type SheetSummary = {
  character_id: number
  level: number
  race: string
  spec: string | null
  specs: { name: string; is_active: boolean }[] // two with the dual spec
  item_level: number | null
  avatar_id: string | null
  portrait: Picture | null
}
