import { allCharacters } from './roster'
import type { People } from './context'
import type { Picture, Raid, Role, SheetSummary, WowClass } from './types'

export type Person = {
  key: string
  name: string
  characterId?: number
  wowClass?: WowClass | null
  picture: Picture | null // null: a silhouette
  isMaybe: boolean
  isGuest: boolean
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
  group: People,
  sheets: Map<number, SheetSummary>,
  over: boolean,
): Person[] {
  const characters = allCharacters(group)
  const frozen = new Map(raid.looks.map((look) => [look.character_id ?? `g${look.guest_id}`, look.picture]))
  const people: Person[] = []
  for (const signup of raid.signups) {
    const character = characters.get(signup.character_id ?? 0)
    if (!character || signup.status === 'no' || (over && !['yes', 'late'].includes(signup.status))) continue
    people.push({
      key: `c${character.id}`,
      name: character.name,
      characterId: character.id,
      wowClass: character.wow_class,
      picture: frozen.get(character.id) ?? sheets.get(character.id)?.portrait ?? null,
      isMaybe: ['maybe', 'bench'].includes(signup.status),
      isGuest: false,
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
      isGuest: true,
      depth: depthOf(guest.role, guest.wow_class),
    })
  }
  return people.sort((a, b) => a.depth - b.depth)
}

export type Placed = Person & {
  x: number // where they stand, in % of the width
  bottom: number // where their feet are, in % of the height
  size: number // how tall they are, in % of the height
}

export const SILHOUETTE = { width: 260, height: 560, center: 0.5 }

const HUMAN = 600 // more or less how tall a normal character is in Blizzard's pictures

/** The big ones are still bigger, but only half as much: otherwise they hide everyone else. */
const relativeSize = ({ picture }: Person) =>
  Math.min(1.25, Math.max(0.75, Math.sqrt((picture ?? SILHOUETTE).height / HUMAN)))

/** Share the people out in rows, like in a school photo. The result starts with the back row. */
export function placePeople(people: Person[]): Placed[] {
  const rowCount = people.length <= 4 ? 1 : people.length <= 13 ? 2 : people.length <= 25 ? 3 : 4
  const height = [66, 53, 45, 38][rowCount - 1]
  const step = [0, 21, 15, 12][rowCount - 1]

  // The rows behind take the ones left over, so they are never shorter than the front one
  const rows: Person[][] = []
  let next = 0
  for (let row = 0; row < rowCount; row++) {
    const size = Math.floor((people.length - next) / (rowCount - row))
    rows.push(people.slice(next, next + size))
    next += size
  }

  const longest = Math.max(...rows.map((row) => row.length))
  const gap = Math.min(16, 80 / (longest - 0.5))
  // Everyone looks out between two of the row in front, so rows take turns: half a step to the side
  const shifts = rows.map((row, index) => ((row.length + index + rows[0].length) % 2 === 0 ? 0 : gap / 2))
  const middle = (Math.min(...shifts) + Math.max(...shifts)) / 2

  return rows
    .flatMap((row, index) =>
      arrange(row, index === rowCount - 1 && rowCount > 1).map((person, position) => ({
        ...person,
        x: 50 + (position - (row.length - 1) / 2) * gap + shifts[index] - middle,
        bottom: 5 + index * step,
        size: height * 0.96 ** index * relativeSize(person),
      })),
    )
    .reverse()
}

/** From left to right. In front, the tall ones go to the sides; in the last row, to the middle. */
function arrange(row: Person[], tallInMiddle: boolean): Person[] {
  const bySize = [...row].sort((a, b) => relativeSize(b) - relativeSize(a))
  if (tallInMiddle) bySize.reverse()
  const left: Person[] = []
  const right: Person[] = []
  bySize.forEach((person, index) => (index % 2 === 0 ? left.push(person) : right.unshift(person)))
  return [...left, ...right]
}
