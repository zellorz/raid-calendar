import type { Character, Guild, Instance, Meta, Player, Week } from './types'

/** Everyone with a character. */
export type People = {
  players: Player[]
  free: Character[] // of the guild, and nobody has claimed them
}

/** What every screen receives from App. */
export type AppData = People & {
  meta: Meta
  hasGuild: boolean
  guild: Guild | null
  me: Player
  week: Week
  instances: Map<string, Instance>
  refresh: () => Promise<void>
}
