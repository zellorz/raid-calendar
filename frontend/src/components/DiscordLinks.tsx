import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import type { DiscordUser, Player } from '../lib/types'
import { useAction } from '../lib/useAction'
import { Button, ErrorText, fieldClass } from './ui'

type Props = { players: Player[]; refresh: () => Promise<void> }

/** For the admin: who is who in Discord, so that answering here or there is the same. */
export default function DiscordLinks({ players, refresh }: Props) {
  const [unknown, setUnknown] = useState<DiscordUser[]>([])
  const { busy, error, run } = useAction()
  const free = players.filter((player) => !player.discord_id)

  useEffect(() => {
    // Only a shortcut: without this list, there are still the IDs
    api.getDiscordUsers().then(setUnknown, () => {})
  }, [players])

  const connect = (player: Player, discordId: string | null) =>
    run(async () => {
      await api.connectDiscord(player.id, discordId)
      await refresh()
    })

  return (
    <section className="rounded bg-panel p-5 sm:p-6">
      <h2 className="font-display text-3xl leading-none font-semibold">Discord</h2>
      <p className="mt-2 max-w-prose text-soft">
        Une a cada uno con su usuario y podrá apuntarse aquí o en Discord. En Discord, con el modo
        desarrollador: clic derecho en su nombre, Copiar ID de usuario.
      </p>
      <ErrorText>{error}</ErrorText>

      {unknown.length > 0 && free.length > 0 && (
        <ul className="mt-4 flex flex-col gap-2 rounded bg-ground p-4">
          {unknown.map((user) => (
            <li key={user.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>
                <strong className="font-semibold">{user.name}</strong> se ha apuntado en Discord.
              </span>
              <select
                aria-label={`Quién es ${user.name}`}
                className={`${fieldClass} w-auto!`}
                value=""
                disabled={busy}
                onChange={(event) => {
                  const player = free.find((entry) => entry.id === Number(event.target.value))
                  if (player) void connect(player, user.id)
                }}
              >
                <option value="">¿Quién es?</option>
                {free.map((player) => (
                  <option key={player.id} value={player.id}>
                    {player.name}
                  </option>
                ))}
              </select>
            </li>
          ))}
        </ul>
      )}

      <ul className="mt-3 grid gap-x-10 lg:grid-cols-2">
        {players.map((player) => (
          <li
            key={player.id}
            className="flex min-h-15 items-center gap-3 border-b border-line py-2"
          >
            <span className="w-28 shrink-0 wrap-anywhere">{player.name}</span>
            {player.discord_id ? (
              <>
                <span className="grow text-[#3ddc3d]">Conectado</span>
                <Button
                  aria-label={`Desconectar a ${player.name}`}
                  disabled={busy}
                  onClick={() => void connect(player, null)}
                >
                  Desconectar
                </Button>
              </>
            ) : (
              <form
                className="flex min-w-0 grow gap-2"
                onSubmit={(event) => {
                  event.preventDefault()
                  const id = new FormData(event.currentTarget).get('discord-id')
                  void connect(player, String(id).trim())
                }}
              >
                <input
                  name="discord-id"
                  aria-label={`ID de Discord de ${player.name}`}
                  className={fieldClass}
                  placeholder="Pega su ID"
                  pattern="\s*\d{15,22}\s*"
                  title="Solo números, entre 15 y 22"
                  inputMode="numeric"
                  autoComplete="off"
                  required
                />
                <Button type="submit" disabled={busy}>
                  Conectar
                </Button>
              </form>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
