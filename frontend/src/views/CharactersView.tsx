import { useContext, useState } from 'react'
import CharacterCard, { SmallCharacterCard } from '../components/CharacterCard'
import CharacterForm from '../components/CharacterForm'
import { CharacterList } from '../components/PlayerEditor'
import { Button, Dialog } from '../components/ui'
import { api } from '../lib/api'
import type { AppData } from '../lib/context'
import { CLASSES, MAX_LEVEL, activeCharacters, mainOf } from '../lib/roster'
import { SheetsContext } from '../lib/sheetsContext'

const CLASS_ORDER = Object.keys(CLASSES)

/** The picture of the whole group. Whoever gets to level 60 with their main earns a big card. */
export default function CharactersView({ data }: { data: AppData }) {
  const { me, players, refresh } = data
  const sheets = useContext(SheetsContext)
  const [open, setOpen] = useState<'mine' | 'new' | null>(null)
  const everyone = players.flatMap((player) => {
    const main = mainOf(player, sheets.byId)
    return activeCharacters(player).map((character) => {
      const sheet = sheets.byId.get(character.id)
      // Without a sheet we don't know the level, so we trust people
      const level = sheet?.level ?? MAX_LEVEL
      return {
        character,
        sheet,
        level,
        nick: player.name,
        isMine: player.id === me.id,
        isRoster: character === main && level >= MAX_LEVEL,
      }
    })
  })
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
        <h1 className="font-display text-4xl leading-none font-bold sm:text-5xl">Personajes</h1>
        <div className="flex flex-wrap gap-2">
          {!hasNone && <Button onClick={() => setOpen('mine')}>Los tuyos</Button>}
          <Button variant="primary" onClick={() => setOpen('new')}>
            Añadir personaje
          </Button>
        </div>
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
        <Dialog title="Los tuyos" onClose={() => setOpen(null)}>
          <CharacterList player={me} refresh={refresh} />
          <Button className="mt-4" onClick={() => setOpen(null)}>
            Listo
          </Button>
        </Dialog>
      )}
      {open === 'new' && (
        <Dialog title="Añadir personaje" onClose={() => setOpen(null)}>
          <CharacterForm
            submitLabel="Añadir"
            onCancel={() => setOpen(null)}
            onSubmit={async (values) => {
              await api.createCharacter(me.id, values)
              await refresh()
              setOpen(null)
            }}
          />
        </Dialog>
      )}
    </>
  )
}
