import { api } from '../lib/api'
import type { AppData } from '../lib/context'
import { formatWhen } from '../lib/dates'
import { useAction } from '../lib/useAction'
import ClassName from './ClassName'
import { Button, ErrorText } from './ui'

/** For the admin: say whose each character of the guild is. */
export default function FreeCharacters({ data }: { data: AppData }) {
  const { guild, players, meta, refresh } = data
  const { busy, error, run } = useAction()
  const free = data.free
    .filter((character) => !character.is_archived)
    .sort((a, b) => (b.level ?? 0) - (a.level ?? 0) || a.name.localeCompare(b.name))

  const change = (action: () => Promise<unknown>) =>
    void run(async () => {
      await action()
      await refresh()
    })

  return (
    <section className="rounded bg-panel p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-3xl leading-none font-semibold">
            Personajes sin usuario <span className="text-muted">{free.length}</span>
          </h2>
          <p className="mt-2 text-soft">
            {guild
              ? `La guild se lee cada 6 horas. La última vez, ${formatWhen(guild.read_at, meta.timezone)}.`
              : 'Aún no se ha podido leer la guild.'}
          </p>
        </div>
        <Button disabled={busy} onClick={() => change(api.refreshGuild)}>
          {busy ? 'Un momento…' : 'Leer la guild ahora'}
        </Button>
      </div>
      <ErrorText>{error}</ErrorText>
      <ul className="mt-4 grid gap-x-8 md:grid-cols-2 xl:grid-cols-3">
        {free.map((character) => (
          <li key={character.id} className="flex min-h-13 items-center gap-3">
            <span className="w-6 text-right text-muted tabular-nums">{character.level}</span>
            <ClassName
              name={character.name}
              wowClass={character.wow_class}
              characterId={character.id}
              className="min-w-0 grow"
            />
            <select
              aria-label={`De quién es ${character.name}`}
              className="min-h-10 w-36 shrink-0 rounded border border-edge bg-ground px-2"
              disabled={busy}
              value=""
              onChange={(event) => {
                const playerId = Number(event.target.value)
                change(() => api.setOwner(character.id, playerId))
              }}
            >
              <option value="">Sin usuario</option>
              {players.map((player) => (
                <option key={player.id} value={player.id}>
                  {player.name}
                </option>
              ))}
            </select>
          </li>
        ))}
      </ul>
    </section>
  )
}
