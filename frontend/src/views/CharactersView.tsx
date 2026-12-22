import ClassName from '../components/ClassName'
import { CharacterList, NickForm } from '../components/PlayerEditor'
import { Button } from '../components/ui'
import type { AppData } from '../lib/context'
import { activeCharacters } from '../lib/roster'

export default function CharactersView({ data, onLeave }: { data: AppData; onLeave: () => void }) {
  const { me, players, refresh } = data
  const others = players.filter((player) => player.id !== me.id)

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="font-display text-4xl leading-none font-bold sm:text-5xl">Personajes</h1>
        <Button onClick={onLeave}>No soy {me.name}</Button>
      </header>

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
                  <dt className="w-28 shrink-0 wrap-anywhere">{player.name}</dt>
                  <dd className="flex flex-wrap gap-x-4 gap-y-1">
                    {activeCharacters(player).map((character) => (
                      <ClassName
                        key={character.id}
                        name={character.name}
                        wowClass={character.wow_class}
                      />
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        )}
      </div>
      <p className="text-muted">
        Iconos de{' '}
        <a href="https://game-icons.net" target="_blank" rel="noreferrer" className="underline">
          game-icons.net
        </a>{' '}
        (CC BY 3.0)
      </p>
    </>
  )
}
