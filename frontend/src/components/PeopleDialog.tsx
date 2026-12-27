import { useContext, useState } from 'react'
import { api } from '../lib/api'
import type { AppData } from '../lib/context'
import { CLASSES, getPlaces, raidCharacters } from '../lib/roster'
import { SheetsContext } from '../lib/sheetsContext'
import { OTHERS, SPOTS, SPOT_LABEL, charactersFor } from '../lib/spots'
import type { Raid, Spot, WowClass } from '../lib/types'
import { useAction } from '../lib/useAction'
import { Button, Dialog, ErrorText, Field, fieldClass } from './ui'

type Props = { raid: Raid; data: AppData; onClose: () => void }

/** To answer for someone else: people who don't do it themselves, and friends from outside. */
export default function PeopleDialog({ raid, data, onClose }: Props) {
  const { players, refresh } = data
  const sheets = useContext(SheetsContext)
  const { busy, error, run } = useAction()
  const [playerId, setPlayerId] = useState('')
  const [name, setName] = useState('')
  const [wowClass, setWowClass] = useState<WowClass | ''>('')
  const places = getPlaces(raid, players)
  const everyone = [
    ...SPOTS.flatMap((spot) => places.spots[spot]),
    ...OTHERS.flatMap((status) => places.others[status]),
  ].sort((a, b) => a.position - b.position)
  const free = players.filter(
    (player) =>
      raidCharacters(player, sheets.byId).length > 0 &&
      !raid.signups.some((signup) => signup.player_id === player.id),
  )
  const player = free.find((player) => player.id === Number(playerId))

  const change = (action: () => Promise<unknown>) =>
    run(async () => {
      await action()
      await refresh()
    })

  const spotButtons = (isOn: (spot: Spot) => boolean, onClick: (spot: Spot) => void) => (
    <div className="flex flex-wrap gap-2">
      {SPOTS.map((spot) => (
        <Button key={spot} disabled={busy || !isOn(spot)} onClick={() => onClick(spot)}>
          {SPOT_LABEL[spot]}
        </Button>
      ))}
    </div>
  )

  return (
    <Dialog title="Apuntar o quitar" onClose={onClose}>
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          <Field label="Alguien del grupo">
            <select
              className={fieldClass}
              value={player ? playerId : ''}
              onChange={(event) => setPlayerId(event.target.value)}
            >
              <option value="">Elige a quién</option>
              {free.map((player) => (
                <option key={player.id} value={player.id}>
                  {player.name}
                </option>
              ))}
            </select>
          </Field>
          {player &&
            spotButtons(
              (spot) => charactersFor(player, spot, sheets.byId).length > 0,
              (spot) =>
                void change(() => api.setSignup(raid.id, player.id, { status: 'yes', spot })),
            )}
        </div>
        <div className="flex flex-col gap-2">
          <Field label="Alguien de fuera">
            <input
              className={fieldClass}
              placeholder="Nombre y apellido del personaje"
              value={name}
              maxLength={40}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          {name.trim().length > 1 && (
            <>
              <select
                aria-label="Clase"
                className={fieldClass}
                value={wowClass}
                onChange={(event) => setWowClass(event.target.value as WowClass | '')}
              >
                <option value="">Clase (opcional)</option>
                {Object.entries(CLASSES).map(([value, { label }]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
              {spotButtons(
                () => true,
                (spot) =>
                  void change(() =>
                    api.addGuest(raid.id, { name: name.trim(), spot, wow_class: wowClass || null }),
                  ).then((isDone) => {
                    if (isDone) setName('')
                  }),
              )}
            </>
          )}
        </div>
        {everyone.length > 0 && (
          <ul className="divide-y divide-line border-t border-line pt-2">
            {everyone.map((entry) => (
              <li key={entry.key} className="flex min-h-11 items-center justify-between gap-3">
                <span>{entry.name}</span>
                {entry.guestId || entry.playerId ? (
                  <button
                    type="button"
                    disabled={busy}
                    aria-label={`Quitar a ${entry.name}`}
                    className="min-h-11 px-2 text-muted hover:text-ink"
                    onClick={() =>
                      void change(() =>
                        entry.guestId
                          ? api.deleteGuest(raid.id, entry.guestId)
                          : api.deleteSignup(raid.id, entry.playerId!),
                      )
                    }
                  >
                    Quitar
                  </button>
                ) : (
                  <span className="px-2 text-muted">Solo en Discord</span>
                )}
              </li>
            ))}
          </ul>
        )}
        <ErrorText>{error}</ErrorText>
        <Button className="self-start" onClick={onClose}>
          Listo
        </Button>
      </div>
    </Dialog>
  )
}
