import { allCharacters } from './roster'
import type { Picture, Player, Raid, Role, SheetSummary, WowClass } from './types'

export type Person = {
  key: string
  name: string
  characterId?: number
  wowClass?: WowClass | null
  picture: Picture | null // null: a silhouette
  isMaybe: boolean
  depth: number // 0 goes in front
}

/** Tanks in front, then whoever fights up close, and casters and healers behind. */
function depthOf(role: Role | null, wowClass?: WowClass | null): number {
  if (role === 'tank') return 0
  if (role === 'healer') return 4
  if (wowClass === 'warrior' || wowClass === 'rogue') return 1
  if (wowClass === 'mage' || wowClass === 'warlock' || wowClass === 'priest' || wowClass === 'hunter')
    return 3
  return 2 // druids, paladins and shamans can be anywhere
}

/** Everyone in the picture. Once the raid is over, dressed as they were that day. */
export function getPeople(
  raid: Raid,
  players: Player[],
  sheets: Map<number, SheetSummary>,
  over: boolean,
): Person[] {
  const characters = allCharacters(players)
  const frozen = new Map(raid.looks.map((look) => [look.character_id ?? `g${look.guest_id}`, look.picture]))
  const people: Person[] = []
  for (const signup of raid.signups) {
    const character = characters.get(signup.character_id ?? 0)
    if (!character || signup.status === 'no' || (over && signup.status !== 'yes')) continue
    people.push({
      key: `c${character.id}`,
      name: character.name,
      characterId: character.id,
      wowClass: character.wow_class,
      picture: frozen.get(character.id) ?? sheets.get(character.id)?.portrait ?? null,
      isMaybe: signup.status === 'maybe',
      depth: depthOf(signup.role ?? character.role, character.wow_class),
    })
  }
  for (const guest of raid.guests) {
    people.push({
      key: `g${guest.id}`,
      name: guest.name,
      wowClass: guest.wow_class,
      picture: frozen.get(`g${guest.id}`) ?? null,
      isMaybe: false,
      depth: depthOf(guest.role, guest.wow_class),
    })
  }
  return people.sort((a, b) => a.depth - b.depth)
}

export type Placed = Person & {
  x: number // where they stand, in % of the width
  bottom: number // in % of the height, like the next one
  scale: number // height of one pixel of the original picture
}

const HUMAN = 600 // more or less how tall a normal character is in Blizzard's pictures

/** Share the people out in rows, like in a school photo. The result starts with the back row. */
export function placePeople(people: Person[]): Placed[] {
  const count = people.length
  const rowCount = count <= 5 ? 1 : count <= 13 ? 2 : count <= 26 ? 3 : 4
  const height = [66, 56, 46, 40][rowCount - 1]
  const step = [0, 17, 13, 11][rowCount - 1]

  const placed: Placed[] = []
  let next = 0
  for (let row = 0; row < rowCount; row++) {
    // The rows behind take the ones left over, so they are never shorter than the front one
    const size = Math.floor((count - next) / (rowCount - row))
    const members = people.slice(next, next + size)
    next += size
    const gap = Math.min(15, 88 / size)
    // Nobody right behind someone else
    const shift = row % 2 === 1 && size % 2 === Math.floor(count / rowCount) % 2 ? gap / 2.5 : 0
    const line = members.map((person, index) => {
      // First one in the middle, then one to each side
      const side = Math.ceil(index / 2) * (index % 2 === 1 ? -1 : 1)
      const even = size % 2 === 0 ? gap / 2 : 0
      return {
        ...person,
        x: 50 + side * gap + even + shift,
        bottom: 5 + row * step,
        scale: (height * 0.94 ** row) / HUMAN,
      }
    })
    placed.unshift(...line.reverse()) // the ones in the middle cover the ones at the sides
  }
  return placed
}
