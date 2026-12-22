import type { Instance, Meta, Player, Week } from './types'

/** What every screen receives from App. */
export type AppData = {
  meta: Meta
  players: Player[]
  me: Player
  week: Week
  instances: Map<string, Instance>
  refresh: () => Promise<void>
}
