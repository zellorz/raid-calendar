import { useState } from 'react'
import DiscordLinks from '../components/DiscordLinks'
import FreeCharacters from '../components/FreeCharacters'
import { CharacterList, NickForm } from '../components/PlayerEditor'
import { Button, ErrorText, Field, fieldClass } from '../components/ui'
import { api } from '../lib/api'
import type { AppData } from '../lib/context'
import { formatWhen } from '../lib/dates'
import type { Player } from '../lib/types'
import { useAction } from '../lib/useAction'

export default function AdminView({ data, onLeave }: { data: AppData; onLeave: () => void }) {
  const { players, meta, refresh } = data
  const [name, setName] = useState('')
  const { busy, error, run } = useAction()

  function remove(player: Player) {
    const warning = `¿Borrar a ${player.name}, con sus personajes y todo lo que hizo en las raids? No se puede deshacer. Los personajes de la guild se quedan, sin usuario.`
    if (!window.confirm(warning)) return
    void run(async () => {
      await api.deletePlayer(player.id)
      await refresh()
    })
  }

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl leading-none font-bold sm:text-5xl">Admin</h1>
          <p className="mt-2 max-w-prose text-soft">
            Aquí cambias o borras a cualquiera. Las raids se borran desde su propia página.
          </p>
          {meta.invite_word && (
            <p className="mt-2">
              Enlace para invitar:{' '}
              <strong className="select-all">
                {window.location.host}/{meta.invite_word}
              </strong>
            </p>
          )}
        </div>
        <Button onClick={onLeave}>Quitar admin de este navegador</Button>
      </header>
      <ErrorText>{error}</ErrorText>
      <form
        className="flex max-w-md items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          void run(async () => {
            await api.createPlayer(name)
            await refresh()
            setName('')
          })
        }}
      >
        <div className="grow">
          <Field label="Añadir a alguien">
            <input
              className={fieldClass}
              placeholder="Su nick"
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
              minLength={2}
              maxLength={40}
            />
          </Field>
        </div>
        <Button type="submit" variant="primary" disabled={busy}>
          Añadir
        </Button>
      </form>
      {data.hasGuild && <FreeCharacters data={data} />}
      {meta.has_discord && <DiscordLinks players={players} refresh={refresh} />}
      <div className="grid items-start gap-6 lg:grid-cols-2">
        {players.map((player) => (
          <section
            key={player.id}
            aria-label={player.name}
            className="flex flex-col gap-4 rounded bg-panel p-5 sm:p-6"
          >
            <NickForm key={player.name} player={player} refresh={refresh} />
            <CharacterList player={player} data={data} canHaveTwoMains />
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
              <span className="text-muted">
                Desde el {formatWhen(player.created_at, meta.timezone)}
              </span>
              <Button variant="danger" disabled={busy} onClick={() => remove(player)}>
                Borrar jugador
              </Button>
            </div>
          </section>
        ))}
      </div>
    </>
  )
}
