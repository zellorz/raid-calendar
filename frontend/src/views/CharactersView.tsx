import { useState } from 'react'
import CharacterForm from '../components/CharacterForm'
import { Button, ErrorText } from '../components/ui'
import { api } from '../lib/api'
import type { AppData } from '../lib/context'
import { CLASSES, ROLE_LABEL, activeCharacters } from '../lib/roster'
import type { Character } from '../lib/types'
import { useAction } from '../lib/useAction'

export default function CharactersView({ data, onLeave }: { data: AppData; onLeave: () => void }) {
  const { me, players, refresh } = data
  const [open, setOpen] = useState<number | 'new' | null>(null)
  const { busy, error, run } = useAction()
  const mine = activeCharacters(me)
  const others = players.filter((player) => player.id !== me.id)

  function remove(character: Character) {
    if (!window.confirm(`¿Quitar a ${character.name}? Las raids que ya hizo se conservan.`)) return
    void run(async () => {
      await api.archiveCharacter(character.id)
      await refresh()
    })
  }

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="font-display text-4xl leading-none font-bold sm:text-5xl">
          Personajes de {me.name}
        </h1>
        <Button onClick={onLeave}>No soy {me.name}</Button>
      </header>
      <ErrorText>{error}</ErrorText>

      <section className="flex max-w-2xl flex-col gap-2">
        {mine.map((character) => (
          <div key={character.id} className="rounded bg-panel px-5 py-4">
            {open === character.id ? (
              <CharacterForm
                initial={character}
                submitLabel="Guardar"
                onCancel={() => setOpen(null)}
                onSubmit={async (values) => {
                  await api.updateCharacter(character.id, values)
                  await refresh()
                  setOpen(null)
                }}
              />
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <div className="min-w-0 grow">
                  <strong
                    className="wrap-anywhere"
                    style={{ color: CLASSES[character.wow_class].color }}
                  >
                    {character.name}
                  </strong>
                  <p className="text-muted">
                    {CLASSES[character.wow_class].label}, {ROLE_LABEL[character.role]}
                  </p>
                </div>
                <Button onClick={() => setOpen(character.id)}>Editar</Button>
                <Button variant="danger" disabled={busy} onClick={() => remove(character)}>
                  Quitar
                </Button>
              </div>
            )}
          </div>
        ))}
        {open === 'new' || mine.length === 0 ? (
          <div className="rounded bg-panel p-5">
            <CharacterForm
              submitLabel="Añadir"
              onCancel={mine.length > 0 ? () => setOpen(null) : undefined}
              onSubmit={async (values) => {
                await api.createCharacter(me.id, values)
                await refresh()
                setOpen(null)
              }}
            />
          </div>
        ) : (
          <Button variant="primary" className="self-start" onClick={() => setOpen('new')}>
            Añadir personaje
          </Button>
        )}
      </section>

      {others.length > 0 && (
        <section>
          <h2 className="mb-3 font-display text-3xl leading-none font-semibold">El grupo</h2>
          <dl className="max-w-2xl rounded bg-panel px-5 py-2">
            {others.map((player) => (
              <div key={player.id} className="flex gap-4 border-b border-line py-3 last:border-b-0">
                <dt className="w-32 shrink-0 wrap-anywhere">{player.name}</dt>
                <dd className="flex flex-wrap gap-x-3">
                  {activeCharacters(player).map((character) => (
                    <span key={character.id} style={{ color: CLASSES[character.wow_class].color }}>
                      {character.name}
                    </span>
                  ))}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}
    </>
  )
}
