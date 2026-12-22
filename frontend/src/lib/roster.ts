import type { Character, Instance, InstanceSlug, Player, Raid, Role, Save, WowClass } from './types'

export const ROLES: Role[] = ['tank', 'healer', 'dps']
export const ROLE_LABEL: Record<Role, string> = { tank: 'Tanque', healer: 'Healer', dps: 'DPS' }
export const ROLE_PLURAL: Record<Role, string> = { tank: 'Tanques', healer: 'Healers', dps: 'DPS' }

// The usual WoW class colors; shaman is lighter so it can be read on a dark background
export const CLASSES: Record<WowClass, { label: string; color: string }> = {
  warrior: { label: 'Guerrero', color: '#c69b6d' },
  paladin: { label: 'Paladín', color: '#f48cba' },
  hunter: { label: 'Cazador', color: '#aad372' },
  rogue: { label: 'Pícaro', color: '#fff468' },
  priest: { label: 'Sacerdote', color: '#ffffff' },
  shaman: { label: 'Chamán', color: '#5aa7f5' },
  mage: { label: 'Mago', color: '#3fc7eb' },
  warlock: { label: 'Brujo', color: '#a3a4f3' },
  druid: { label: 'Druida', color: '#ff8c2b' },
}

export const INSTANCE_BG: Record<InstanceSlug, string> = {
  barrow_deeps: 'bg-barrow',
  hyjal_summit: 'bg-hyjal',
}
export const INSTANCE_TEXT: Record<InstanceSlug, string> = {
  barrow_deeps: 'text-barrow',
  hyjal_summit: 'text-hyjal',
}

export const activeCharacters = (player: Player) => player.characters.filter((c) => !c.is_archived)

export function allCharacters(players: Player[]): Map<number, Character> {
  return new Map(players.flatMap((player) => player.characters.map((c) => [c.id, c])))
}

export type Member = {
  key: string
  name: string
  color?: string
  playerId?: number
  guestId?: number
}

export type RoleGroup = { role: Role; members: Member[]; missing: number }

/** Group the people who said yes, plus the guests, by role. */
export function getRoster(raid: Raid, instance: Instance, players: Player[]) {
  const characters = allCharacters(players)
  const targets: Record<Role, number> = {
    tank: instance.tanks,
    healer: instance.healers,
    dps: instance.dps,
  }
  const groups: RoleGroup[] = ROLES.map((role) => {
    const members: Member[] = [
      ...raid.signups
        .filter((signup) => signup.status === 'yes' && signup.role === role)
        .map((signup) => {
          const character = characters.get(signup.character_id ?? 0)
          return {
            key: `p${signup.player_id}`,
            name: character?.name ?? '?',
            color: character && CLASSES[character.wow_class].color,
            playerId: signup.player_id,
          }
        }),
      ...raid.guests
        .filter((guest) => guest.role === role)
        .map((guest) => ({ key: `g${guest.id}`, name: guest.name, guestId: guest.id })),
    ]
    return { role, members, missing: Math.max(0, targets[role] - members.length) }
  })
  const namesOf = (status: 'maybe' | 'no') =>
    raid.signups
      .filter((signup) => signup.status === status)
      .map((signup) => players.find((player) => player.id === signup.player_id)?.name ?? '?')
  const answered = new Set(raid.signups.map((signup) => signup.player_id))
  return {
    groups,
    count: groups.reduce((total, group) => total + group.members.length, 0),
    maybe: namesOf('maybe'),
    no: namesOf('no'),
    pending: players.filter((player) => !answered.has(player.id)).map((player) => player.name),
  }
}

export const findSave = (saves: Save[], characterId: number, instance: InstanceSlug) =>
  saves.find((save) => save.character_id === characterId && save.instance === instance)
