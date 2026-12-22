import { useState, type ReactNode } from 'react'
import { api } from '../lib/api'
import type { AppData } from '../lib/context'
import { formatDuration } from '../lib/dates'
import { allCharacters, bossLogText } from '../lib/roster'
import type { LogPreview, Raid } from '../lib/types'
import { useAction } from '../lib/useAction'
import ClassName from './ClassName'
import { Button, Dialog, ErrorText } from './ui'

type Props = {
  raid: Raid
  data: AppData
  url: string
  preview: LogPreview
  onClose: () => void
}

/** Show what the log says and let the person confirm it before saving. */
export default function LogDialog({ raid, data, url, preview, onClose }: Props) {
  const [removeAbsent, setRemoveAbsent] = useState(true)
  const [addOutsiders, setAddOutsiders] = useState(false)
  const { busy, error, run } = useAction()
  const characters = allCharacters(data.players)
  const dead = preview.bosses.filter((log) => log.kill_seconds !== null).length
  const names = (ids: number[]) =>
    ids.flatMap((id) => {
      const character = characters.get(id)
      return character ? [{ name: character.name, wow_class: character.wow_class }] : []
    })

  return (
    <Dialog title="Esto dice el log" onClose={onClose}>
      <form
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault()
          void run(async () => {
            await api.applyLog(raid.id, {
              url,
              bosses: preview.bosses,
              seconds: preview.seconds,
              character_ids: preview.character_ids,
              remove_character_ids: removeAbsent ? preview.absent_character_ids : [],
              guests: addOutsiders
                ? preview.outsiders.map((outsider) => ({ ...outsider, role: 'dps' as const }))
                : [],
            })
            await data.refresh()
            onClose()
          })
        }}
      >
        <Block title={`Bosses muertos: ${dead}, en ${formatDuration(preview.seconds * 1000)}`}>
          <ul>
            {preview.bosses.map((log) => (
              <li key={log.boss} className="flex flex-wrap justify-between gap-x-4">
                <span className={log.kill_seconds === null ? '' : 'font-semibold'}>{log.boss}</span>
                <span className="text-soft">{bossLogText(log)}</span>
              </li>
            ))}
          </ul>
        </Block>
        <Block title={`Del grupo: ${preview.character_ids.length}`}>
          {preview.character_ids.length > 0 ? (
            <People people={names(preview.character_ids)} />
          ) : (
            <p className="text-soft">
              No reconozco a nadie. ¿Están los personajes con nombre y apellido?
            </p>
          )}
        </Block>
        {preview.absent_character_ids.length > 0 && (
          <Block title="Apuntados que no salen en el log">
            <People people={names(preview.absent_character_ids)} />
            <Check checked={removeAbsent} onChange={setRemoveAbsent}>
              Quitarlos de la raid
            </Check>
          </Block>
        )}
        {preview.outsiders.length > 0 && (
          <Block title={`De fuera: ${preview.outsiders.length}`}>
            <People people={preview.outsiders} />
            <Check checked={addOutsiders} onChange={setAddOutsiders}>
              Añadirlos como invitados. Saldrán todos como DPS, porque no leemos el rol.
            </Check>
          </Block>
        )}
        <ErrorText>{error}</ErrorText>
        <div className="flex gap-2">
          <Button type="submit" variant="primary" disabled={busy}>
            Guardar en la raid
          </Button>
          <Button onClick={onClose}>Cancelar</Button>
        </div>
      </form>
    </Dialog>
  )
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-1 text-muted">{title}</h3>
      {children}
    </section>
  )
}

function People({ people }: { people: LogPreview['outsiders'] }) {
  return (
    <p className="flex flex-wrap gap-x-4 gap-y-1">
      {people.map((person) => (
        <ClassName key={person.name} name={person.name} wowClass={person.wow_class} />
      ))}
    </p>
  )
}

function Check({
  checked,
  onChange,
  children,
}: {
  checked: boolean
  onChange: (checked: boolean) => void
  children: ReactNode
}) {
  return (
    <label className="mt-1 flex min-h-11 cursor-pointer items-center gap-3">
      <input
        type="checkbox"
        className="size-5 shrink-0 accent-accent"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      {children}
    </label>
  )
}
