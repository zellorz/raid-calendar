import { useContext, useState } from 'react'
import AddCharacter from '../components/AddCharacter'
import CharacterCard, { SmallCharacterCard } from '../components/CharacterCard'
import GuildEmblem from '../components/GuildEmblem'
import { CharacterList } from '../components/PlayerEditor'
import { Button, Dialog } from '../components/ui'
import type { AppData } from '../lib/context'
import { formatDate } from '../lib/dates'
import { CLASSES, MAX_LEVEL, activeCharacters, levelOf, mainsOf } from '../lib/roster'
import { SheetsContext } from '../lib/sheetsContext'
import type { Character, Guild, Player } from '../lib/types'

const CLASS_ORDER = Object.keys(CLASSES)

/** The picture of the whole group. Whoever gets to level 60 with their main earns a big card. */
export default function CharactersView({ data }: { data: AppData }) {
  const { me, players, free, guild } = data
  const sheets = useContext(SheetsContext)
  const [open, setOpen] = useState<'mine' | 'new' | null>(null)
  const entryOf = (character: Character, player?: Player) => ({
    character,
    sheet: sheets.byId.get(character.id),
    level: levelOf(character, sheets.byId),
    nick: player?.name,
    isMine: player?.id === me.id,
    // Nobody has said which one is the main of the ones without a player, so all of them are
    isRoster:
      (!player || mainsOf(player, sheets.byId).includes(character)) &&
      levelOf(character, sheets.byId) >= MAX_LEVEL,
  })
  const everyone = [
    ...players.flatMap((player) => activeCharacters(player).map((c) => entryOf(c, player))),
    ...free.filter((c) => !c.is_archived).map((c) => entryOf(c)),
  ]
  const byClass = (a: (typeof everyone)[number], b: (typeof everyone)[number]) =>
    CLASS_ORDER.indexOf(a.character.wow_class) - CLASS_ORDER.indexOf(b.character.wow_class) ||
    a.character.name.localeCompare(b.character.name)
  const roster = everyone.filter((entry) => entry.isRoster).sort(byClass)
  const rest = everyone
    .filter((entry) => !entry.isRoster)
    .sort((a, b) => b.level - a.level || byClass(a, b))
  const hasNone = activeCharacters(me).length === 0

  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-4">
        {guild ? (
          <GuildTitle guild={guild} everyone={everyone.filter((e) => e.character.in_guild)} />
        ) : (
          <h1 className="font-display text-4xl leading-none font-bold sm:text-5xl">Personajes</h1>
        )}
        <Button variant="primary" onClick={() => setOpen(hasNone ? 'new' : 'mine')}>
          {hasNone ? 'Añadir personaje' : 'Mis personajes'}
        </Button>
      </header>

      {roster.length > 0 && (
        <section>
          <h2 className="mb-4 font-display text-3xl leading-none font-semibold">
            Roster <span className="text-muted">{roster.length}</span>
          </h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
            {roster.map(({ character, sheet, nick, isMine }) => (
              <CharacterCard key={character.id} {...{ character, sheet, nick, isMine }} />
            ))}
          </div>
        </section>
      )}
      {rest.length > 0 && (
        <section
          aria-label="Los demás personajes"
          className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
        >
          {rest.map(({ character, sheet, nick, isMine }) => (
            <SmallCharacterCard key={character.id} {...{ character, sheet, nick, isMine }} />
          ))}
        </section>
      )}
      <p className="text-muted">
        Iconos de clase de{' '}
        <a href="https://game-icons.net" target="_blank" rel="noreferrer" className="underline">
          game-icons.net
        </a>{' '}
        (CC BY 3.0). Equipo e imágenes de personajes, de Blizzard.
      </p>

      {open === 'mine' && (
        <Dialog title="Mis personajes" onClose={() => setOpen(null)}>
          <CharacterList player={me} data={data} />
          <Button className="mt-4" onClick={() => setOpen(null)}>
            Listo
          </Button>
        </Dialog>
      )}
      {open === 'new' && (
        <Dialog title="Añadir personaje" onClose={() => setOpen(null)}>
          <AddCharacter player={me} data={data} onClose={() => setOpen(null)} />
        </Dialog>
      )}
    </>
  )
}

type TitleProps = { guild: Guild; everyone: { level: number }[] }

function GuildTitle({ guild, everyone }: TitleProps) {
  const top = everyone.filter((entry) => entry.level >= MAX_LEVEL).length
  return (
    <div className="flex items-center gap-4 sm:gap-5">
      <GuildEmblem guild={guild} />
      <div>
        <h1 className="font-display text-4xl leading-none font-bold sm:text-5xl">{guild.name}</h1>
        <p className="mt-2 text-soft">
          {everyone.length} personajes, {top} a nivel {MAX_LEVEL}.
          {guild.founded_at && ` Desde el ${formatDay(guild.founded_at)}.`}
        </p>
      </div>
    </div>
  )
}

const formatDay = (moment: string) =>
  formatDate(moment.slice(0, 10), { day: 'numeric', month: 'long', year: 'numeric' })
