import { useContext } from 'react'
import ClassName from '../components/ClassName'
import { CharacterList, NickForm } from '../components/PlayerEditor'
import { Button } from '../components/ui'
import { pictureUrl } from '../lib/api'
import type { AppData } from '../lib/context'
import { activeCharacters } from '../lib/roster'
import { formatItemLevel } from '../lib/sheet'
import { SheetsContext } from '../lib/sheetsContext'
import type { Character } from '../lib/types'

export default function CharactersView({ data, onLeave }: { data: AppData; onLeave: () => void }) {
  const { me, meta, players, refresh } = data
  const others = players.filter((player) => player.id !== me.id)

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="font-display text-4xl leading-none font-bold sm:text-5xl">Personajes</h1>
        <Button onClick={onLeave}>No soy {me.name}</Button>
      </header>
      {meta.has_sheets && (
        <p className="text-soft">Toca un nombre para ver su equipo, stats y talentos.</p>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <section className="flex flex-col gap-5 rounded bg-panel p-5 sm:p-6">
          <NickForm key={me.name} player={me} refresh={refresh} />
          <CharacterList player={me} refresh={refresh} />
        </section>

        {others.length > 0 && (
          <section className="rounded bg-panel p-5 sm:p-6">
            <h2 className="mb-2 font-display text-3xl leading-none font-semibold">El grupo</h2>
            <dl>
              {others.map((player) => (
                <div key={player.id} className="flex gap-4 border-b border-line py-3 last:border-b-0">
                  <dt className="w-24 shrink-0 py-1 wrap-anywhere text-soft sm:w-28">{player.name}</dt>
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
      {sheet?.avatar_id && (
        <img src={pictureUrl(sheet.avatar_id)} alt="" loading="lazy" className="size-11 rounded" />
      )}
      <div className="min-w-0">
        <ClassName
          name={character.name}
          wowClass={character.wow_class}
          characterId={character.id}
          hasFace={false}
        />
        {details && <p className="text-sm text-muted">{details}</p>}
      </div>
    </div>
  )
}
