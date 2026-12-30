import { useContext, useState } from 'react'
import { api } from '../lib/api'
import type { AppData } from '../lib/context'
import { CLASSES, ROLE_LABEL, activeCharacters, mainsOf } from '../lib/roster'
import { SheetsContext } from '../lib/sheetsContext'
import type { Character, Player } from '../lib/types'
import { useAction } from '../lib/useAction'
import AddCharacter from './AddCharacter'
import CharacterFace from './CharacterFace'
import CharacterForm from './CharacterForm'
import ClassName from './ClassName'
import { Button, ErrorText, Field, fieldClass } from './ui'

type Props = { player: Player; refresh: () => Promise<void> }

/** Change the nick of a player. */
export function NickForm({ player, refresh, onSaved }: Props & { onSaved?: () => void }) {
  const [name, setName] = useState(player.name)
  const { busy, error, run } = useAction()
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault()
        void run(async () => {
          await api.renamePlayer(player.id, name)
          await refresh()
          onSaved?.()
        })
      }}
    >
      <div className="flex items-end gap-2">
        <div className="grow">
          <Field label="Nick">
            <input
              className={fieldClass}
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
              minLength={2}
              maxLength={40}
              autoComplete="off"
            />
          </Field>
        </div>
        <Button type="submit" disabled={busy || name.trim() === player.name}>
          Cambiar
        </Button>
      </div>
      <ErrorText>{error}</ErrorText>
    </form>
  )
}

/** Add, edit and remove the characters of a player. */
export function CharacterList({
  player,
  data,
  canHaveTwoMains = false,
}: {
  player: Player
  data: AppData
  canHaveTwoMains?: boolean
}) {
  const { refresh } = data
  const [open, setOpen] = useState<number | 'new' | null>(null)
  const { busy, error, run } = useAction()
  const characters = activeCharacters(player)
  const mains = mainsOf(player, useContext(SheetsContext).byId)

  function change(action: () => Promise<unknown>) {
    void run(async () => {
      await action()
      await refresh()
    })
  }

  function remove(character: Character) {
    const effect = character.in_guild
      ? 'Seguirá en la guild, pero sin usuario.'
      : 'Las raids que ya hizo se conservan.'
    if (!window.confirm(`¿Quitar a ${character.name}? ${effect}`)) return
    change(() => api.archiveCharacter(character.id))
  }

  return (
    <div className="flex flex-col">
      <ErrorText>{error}</ErrorText>
      {characters.map((character) => (
        <div key={character.id} className="border-b border-line py-3">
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
              <CharacterFace characterId={character.id} wowClass={character.wow_class} />
              <div className="ml-1 min-w-0 grow">
                <ClassName
                  name={character.name}
                  wowClass={character.wow_class}
                  characterId={character.id}
                  className="font-semibold"
                />
                <p className="text-muted">
                  {CLASSES[character.wow_class].label}, {ROLE_LABEL[character.role]}
                  {characters.length > 1 && mains.includes(character) && (
                    <span className="text-accent">, main</span>
                  )}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {!mains.includes(character) && (
                  <Button disabled={busy} onClick={() => change(() => api.chooseMain(character.id))}>
                    Hacer main
                  </Button>
                )}
                {canHaveTwoMains && !mains.includes(character) && mains.length === 1 && (
                  <Button
                    disabled={busy}
                    onClick={() =>
                      change(() => api.setMains(player.id, [mains[0].id, character.id]))
                    }
                  >
                    Segundo main
                  </Button>
                )}
                {canHaveTwoMains && mains.includes(character) && mains.length > 1 && (
                  <Button
                    disabled={busy}
                    onClick={() =>
                      change(() =>
                        api.setMains(
                          player.id,
                          mains.filter((other) => other !== character).map((other) => other.id),
                        ),
                      )
                    }
                  >
                    Pasar a alt
                  </Button>
                )}
                <Button onClick={() => setOpen(character.id)}>Editar</Button>
                <Button variant="danger" disabled={busy} onClick={() => remove(character)}>
                  Quitar
                </Button>
              </div>
            </div>
          )}
        </div>
      ))}
      <div className="pt-4">
        {open === 'new' ? (
          <AddCharacter player={player} data={data} onClose={() => setOpen(null)} />
        ) : (
          <Button
            variant={characters.length === 0 ? 'primary' : 'secondary'}
            onClick={() => setOpen('new')}
          >
            Añadir personaje
          </Button>
        )}
      </div>
    </div>
  )
}
