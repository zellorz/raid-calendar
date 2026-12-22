import WeekHeader from '../components/WeekHeader'
import { ErrorText } from '../components/ui'
import { api } from '../lib/api'
import type { AppData } from '../lib/context'
import { CLASSES, INSTANCE_BG, ROLE_LABEL, activeCharacters, findSave } from '../lib/roster'
import type { Character, Instance } from '../lib/types'
import { useAction } from '../lib/useAction'

const cell = 'border-b border-line px-3 py-2.5 text-left group-last:border-b-0 sm:px-4'
const wide = 'hidden sm:table-cell' // on a phone, only the character and its saves

export default function SavesView({ data }: { data: AppData }) {
  const { meta, players, week, refresh } = data
  const { busy, error, run } = useAction()
  const rows = players.flatMap((player) =>
    activeCharacters(player).map((character) => ({ player, character })),
  )

  function changeSave(character: Character, instance: Instance, bosses: number) {
    void run(async () => {
      await api.setSave({
        character_id: character.id,
        instance: instance.slug,
        week: week.week,
        bosses,
      })
      await refresh()
    })
  }

  return (
    <>
      <WeekHeader week={week} path="/saves" title="Quién está libre" />
      <ErrorText>{error}</ErrorText>
      <div className="overflow-x-auto rounded bg-panel">
        <table className="w-full border-separate border-spacing-0">
          <thead>
            <tr className="text-muted">
              <th scope="col" className={`${cell} font-medium`}>
                Personaje
              </th>
              <th scope="col" className={`${cell} ${wide} font-medium`}>
                Jugador
              </th>
              <th scope="col" className={`${cell} ${wide} font-medium`}>
                Rol
              </th>
              {meta.instances.map((instance) => (
                <th key={instance.slug} scope="col" className={`${cell} font-medium`}>
                  {instance.name}
                </th>
              ))}
              <th scope="col" className={`${cell} ${wide} font-medium`}>
                Semana anterior
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ player, character }) => (
              <tr key={character.id} className="group">
                <th
                  scope="row"
                  className={`${cell} font-semibold`}
                  style={{ color: CLASSES[character.wow_class].color }}
                >
                  {character.name}
                </th>
                <td className={`${cell} ${wide}`}>{player.name}</td>
                <td className={`${cell} ${wide}`}>{ROLE_LABEL[character.role]}</td>
                {meta.instances.map((instance) => {
                  const save = findSave(week.saves, character.id, instance.slug)
                  return (
                    <td key={instance.slug} className={cell}>
                      {save?.source === 'raid' ? (
                        <span
                          className={`inline-flex h-10 items-center rounded-sm px-3 font-semibold text-ground ${INSTANCE_BG[instance.slug]}`}
                        >
                          {save.bosses} de {instance.bosses.length}
                        </span>
                      ) : (
                        <select
                          aria-label={`Save de ${character.name} en ${instance.name}`}
                          disabled={busy}
                          value={save?.bosses ?? 0}
                          onChange={(event) =>
                            changeSave(character, instance, Number(event.target.value))
                          }
                          className={`h-10 rounded-sm px-2 ${
                            save
                              ? `font-semibold text-ground [&_option]:bg-panel [&_option]:text-ink ${INSTANCE_BG[instance.slug]}`
                              : 'bg-transparent hover:bg-raised [&_option]:bg-panel'
                          }`}
                        >
                          <option value={0}>Libre</option>
                          {instance.bosses.map((boss, index) => (
                            <option key={boss} value={index + 1}>
                              {index + 1} de {instance.bosses.length}
                            </option>
                          ))}
                        </select>
                      )}
                    </td>
                  )
                })}
                <td className={`${cell} ${wide} text-muted`}>
                  {meta.instances
                    .filter((i) => findSave(week.previous_saves, character.id, i.slug))
                    .map((i) => i.name)
                    .join(', ') || 'Ninguna'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="p-5 text-soft">Aún no hay personajes.</p>}
      </div>
      <p className="max-w-prose text-soft">
        Los saves de nuestras raids salen solos al apuntar los jefes muertos. Si has ido con otra
        gente, cambia «Libre» por los jefes que llevas.
      </p>
    </>
  )
}
