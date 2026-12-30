import { pictureUrl } from '../lib/api'
import type { Guild } from '../lib/types'

/** Like the tabard of the guild: its colors, and its drawing in the middle. */
export default function GuildEmblem({ guild }: { guild: Guild }) {
  const { background = '#2b2e33', border = '#5a5f67' } = guild.colors
  return (
    <svg viewBox="0 0 64 74" className="h-18 w-auto shrink-0 sm:h-22" aria-hidden="true">
      <path
        d="M3.500 3.500h57v48L32 69.500 3.500 51.500Z"
        fill={background}
        stroke={border}
        strokeWidth="4"
        strokeLinejoin="round"
      />
      {guild.emblem_id && (
        <image href={pictureUrl(guild.emblem_id)} x="11" y="9" width="42" height="44" />
      )}
    </svg>
  )
}
