import CharacterFace from '../components/CharacterFace'
import WeekHeader from '../components/WeekHeader'
import ClassName from '../components/ClassName'
import { ErrorText } from '../components/ui'
import { api } from '../lib/api'
import type { AppData } from '../lib/context'
import { INSTANCE_BG, ROLE_LABEL, activeCharacters, findSave, saveLabel } from '../lib/roster'
import type { Character, Instance } from '../lib/types'
import { useAction } from '../lib/useAction'

const cell = 'border-b border-line px-1.5 py-2.5 text-left group-last:border-b-0 sm:px-4'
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
                  {instance.short_name}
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
                >
                  <span className="flex items-center gap-3">
                    <CharacterFace
                      characterId={character.id}
                      wowClass={character.wow_class}
                      className="size-10 max-sm:hidden"
                    />
                    <ClassName
                      name={character.name}
                      wowClass={character.wow_class}
                      characterId={character.id}
                      className="max-sm:text-sm"
                    />
                  </span>
                </th>
                <td className={`${cell} ${wide}`}>{player.name}</td>
                <td className={`${cell} ${wide}`}>{ROLE_LABEL[character.role]}</td>
                {meta.instances.map((instance) => {
                  const save = findSave(week.saves, character.id, instance.slug)
                  // Nothing left to change by hand
                  const isFixed =
                    save?.source === 'raid' ||
                    (save?.source === 'log' && save.bosses === instance.bosses.length)
                  return (
                    <td key={instance.slug} className={cell}>
                      <div className="flex items-center gap-1 max-sm:flex-col max-sm:items-start">
                      {save && isFixed ? (
                        <span
                          className={`inline-flex h-10 items-center rounded-sm px-2 font-semibold sm:px-3 text-ground ${INSTANCE_BG[instance.slug]}`}
                        >
                          {saveLabel(save.bosses, instance)}
                        </span>
                      ) : (
                        <select
                          aria-label={`Save de ${character.name} en ${instance.name}`}
                          disabled={busy}
                          value={save?.bosses ?? 0}
                          onChange={(event) =>
                            changeSave(character, instance, Number(event.target.value))
                          }
                          className={`h-10 max-w-full rounded-sm px-1 sm:px-2 ${
                            save
                              ? `font-semibold text-ground [&_option]:bg-panel [&_option]:text-ink ${INSTANCE_BG[instance.slug]}`
                              : 'bg-transparent hover:bg-raised [&_option]:bg-panel'
                          }`}
                        >
                          {/* What a log says is a fact: by hand it can only go up */}
                          {save?.source !== 'log' && <option value={0}>Libre</option>}
                          {instance.bosses.map((boss, index) =>
                            save?.source === 'log' && index + 1 < save.bosses ? null : (
                              <option key={boss} value={index + 1}>
                                {saveLabel(index + 1, instance)}
                              </option>
                            ),
                          )}
                        </select>
                      )}
                        <span className="flex">
                          {save?.reports.map((report, index) => (
                            <LogButton
                              key={report}
                              report={report}
                              label={
                                save.reports.length > 1
                                  ? `Abrir el log ${index + 1} de ${save.reports.length}`
                                  : 'Abrir el log'
                              }
                            />
                          ))}
                        </span>
                      </div>
                    </td>
                  )
                })}
                <td className={`${cell} ${wide} text-muted`}>
                  {meta.instances
                    .filter((i) => findSave(week.previous_saves, character.id, i.slug))
                    .map((i) => i.short_name)
                    .join(', ') || 'Ninguna'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="p-5 text-soft">Aún no hay personajes.</p>}
      </div>
      <p className="max-w-prose text-soft">
        Los saves salen de nuestras raids y de los logs públicos de cualquiera, así que un pug con log
        aparece solo. Tarda hasta media hora. Si nadie subió el log, cambia «Libre» por los bosses que
        llevas.
      </p>
    </>
  )
}

/** The emblem of Warcraft Logs, which is the left end of its logo. */
function LogButton({ report, label }: { report: string; label: string }) {
  return (
    <a
      href={`https://forever.warcraftlogs.com/reports/${report}`}
      target="_blank"
      rel="noreferrer"
      title={label}
      aria-label={label}
      className="flex h-10 w-7 items-center justify-center sm:w-9 rounded-sm transition-colors hover:bg-raised"
    >
      <img src="/logos/warcraftlogs.png" alt="" className="size-6 shrink-0 object-cover object-left" />
    </a>
  )
}
