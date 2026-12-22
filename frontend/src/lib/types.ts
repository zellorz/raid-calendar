// Same shapes as the Pydantic schemas of the API

export type Role = 'tank' | 'healer' | 'dps' | 'flex'
export type Status = 'yes' | 'maybe' | 'no'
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

export type Meta = { timezone: string; is_admin: boolean; can_read_logs: boolean; instances: Instance[] }

export type CharacterInput = { name: string; wow_class: WowClass; role: Role }

export type Character = CharacterInput & {
  id: number
  player_id: number
  is_archived: boolean
}

export type Player = { id: number; name: string; created_at: string; characters: Character[] }

export type Signup = {
  player_id: number
  character_id: number | null
  role: Role | null
  status: Status
}

export type GuestInput = { name: string; role: Role; wow_class: WowClass | null }

export type Guest = GuestInput & { id: number }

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
  log_url: string | null
  signups: Signup[]
  guests: Guest[]
  kills: string[]
  boss_logs: BossLog[]
  log_seconds: number | null
  loot: Loot[]
  part: number // 1, or more when it continues an earlier raid
  continues_id: number | null
  continued_by_id: number | null
  earlier_kills: string[]
  earlier_character_ids: number[]
}

/** How a boss went in a raid, according to its log. */
export type BossLog = {
  boss: string
  wipes: number
  kill_seconds: number | null // null: it did not die
  best_percent: number | null
}

export type InstanceProgress = {
  instance: InstanceSlug
  bosses: {
    boss: string
    kills: number
    first_raid_id: number | null
    first_killed_at: string | null
    best_seconds: number | null
  }[]
}

/** What a log says about a raid, before saving anything. */
export type LogPreview = {
  bosses: BossLog[]
  seconds: number
  character_ids: number[]
  absent_character_ids: number[]
  outsiders: { name: string; wow_class: WowClass | null }[]
}

export type LogApply = {
  url: string
  bosses: BossLog[]
  seconds: number
  character_ids: number[]
  remove_character_ids: number[]
  guests: GuestInput[]
}

export type Save = {
  character_id: number
  instance: InstanceSlug
  bosses: number
  source: 'raid' | 'manual'
}

export type Week = {
  week: string
  starts_at: string
  ends_at: string
  is_current: boolean
  raids: Raid[]
  saves: Save[]
  previous_saves: Save[]
}

export type LootImportResult = { added: number; already_there: number; outside_raid: number }
