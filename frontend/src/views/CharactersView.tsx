import { useContext } from 'react'
import CharacterFace from '../components/CharacterFace'
import ClassName from '../components/ClassName'
import { CharacterList } from '../components/PlayerEditor'
import type { AppData } from '../lib/context'
import { activeCharacters } from '../lib/roster'
import { formatItemLevel } from '../lib/sheet'
import { SheetsContext } from '../lib/sheetsContext'
import type { Character } from '../lib/types'

export default function CharactersView({ data }: { data: AppData }) {
  const { me, players, refresh } = data
  const group = players.filter((player) => activeCharacters(player).length > 0)

  return (
    <>
      <h1 className="font-display text-4xl leading-none font-bold sm:text-5xl">Personajes</h1>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <section className="rounded bg-panel p-5 sm:p-6">
          <h2 className="mb-2 font-display text-3xl leading-none font-semibold">Los tuyos</h2>
          <CharacterList player={me} refresh={refresh} />
        </section>

        {/* Everyone, also yourself: it is the picture of the whole group */}
        {group.length > 0 && (
          <section className="rounded bg-panel p-5 sm:p-6">
            <h2 className="mb-2 font-display text-3xl leading-none font-semibold">El grupo</h2>
            <dl>
              {group.map((player) => (
                <div key={player.id} className="flex gap-4 border-b border-line py-3 last:border-b-0">
                  <dt
                    className={`w-20 shrink-0 py-4 wrap-anywhere sm:w-28 ${player.id === me.id ? 'font-semibold' : 'text-soft'}`}
                  >
                    {player.name}
                  </dt>
                  <dd className="flex min-w-0 grow flex-col gap-3">
                    {activeCharacters(player).map((character) => (
                      <GroupCharacter key={character.id} character={character} />
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        )}
      </div>
      <p className="text-muted">
        Iconos de clase de{' '}
        <a href="https://game-icons.net" target="_blank" rel="noreferrer" className="underline">
          game-icons.net
        </a>{' '}
        (CC BY 3.0). Equipo e imágenes de personajes, de Blizzard.
      </p>
    </>
  )
}

function GroupCharacter({ character }: { character: Character }) {
  const sheet = useContext(SheetsContext).byId.get(character.id)
  const level = sheet && sheet.level < 60 ? `Nivel ${sheet.level}` : null
  const itemLevel = sheet?.item_level ? `ilvl ${formatItemLevel(sheet.item_level)}` : null
  const details = [level, sheet?.spec, itemLevel].filter(Boolean).join(', ')
  return (
    <div className="flex items-center gap-3">
      <CharacterFace characterId={character.id} wowClass={character.wow_class} />
      <div className="min-w-0">
        <ClassName
          name={character.name}
          wowClass={character.wow_class}
          characterId={character.id}
        />
        {details && <p className="text-sm text-muted">{details}</p>}
      </div>
    </div>
  )
}
