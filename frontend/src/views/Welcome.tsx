import { useState } from 'react'
import { Button, ErrorText, Field, fieldClass } from '../components/ui'
import { api } from '../lib/api'
import type { Player } from '../lib/types'
import { useAction } from '../lib/useAction'

type Props = { players: Player[]; onEnter: (player: Player, isNew: boolean) => Promise<void> }

/** First visit: there are no accounts, each person just says who they are. */
export default function Welcome({ players, onEnter }: Props) {
  const [name, setName] = useState('')
  const { busy, error, run } = useAction()
  return (
    <main className="mx-auto flex max-w-md flex-col gap-8 px-5 py-16">
      <h1 className="font-display text-5xl leading-none font-bold">¿Quién eres?</h1>
      {players.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {players.map((player) => (
            <Button key={player.id} disabled={busy} onClick={() => void run(() => onEnter(player, false))}>
              {player.name}
            </Button>
          ))}
        </div>
      )}
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault()
          void run(async () => onEnter(await api.createPlayer(name), true))
        }}
      >
        <Field label={players.length > 0 ? 'Si no estás en la lista, tu nick' : 'Tu nick'}>
          <input
            className={fieldClass}
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
            minLength={2}
            maxLength={40}
          />
        </Field>
        <p className="-mt-2 text-soft">
          Como te llamamos en el grupo, <strong>NO el nombre de tu personaje</strong>. Los personajes
          se añaden después.
        </p>
        <ErrorText>{error}</ErrorText>
        <Button type="submit" variant="primary" className="self-start" disabled={busy}>
          Entrar
        </Button>
      </form>
    </main>
  )
}
