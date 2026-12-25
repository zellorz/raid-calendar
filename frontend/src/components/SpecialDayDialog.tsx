import { useEffect, useState } from 'react'
import { api, pictureUrl } from '../lib/api'
import type { AppData } from '../lib/context'
import { cropToBlob, readImage, type Crop } from '../lib/crop'
import { addDays, formatDate } from '../lib/dates'
import type { SpecialDay } from '../lib/types'
import { useAction } from '../lib/useAction'
import ImageCropper from './ImageCropper'
import { Button, Dialog, ErrorText, Field, fieldClass } from './ui'

const COLORS = ['#c0392b', '#1f7a4d', '#b8860b', '#2b6cb0', '#7c4dbd', '#c2477f', '#4a5568']

type Props = { data: AppData; special?: SpecialDay; onClose: () => void }

/** Only for the admin: create a special day of the week on the screen, or change it. */
export default function SpecialDayDialog({ data, special, onClose }: Props) {
  const { week, refresh } = data
  const days = Array.from({ length: 7 }, (_, index) => addDays(week.week, index))
  const isTaken = (day: string) => week.special_days.some((other) => other.day === day)
  const [day, setDay] = useState(special?.day ?? days.find((d) => !isTaken(d)) ?? days[0])
  const [title, setTitle] = useState(special?.title ?? '')
  const [message, setMessage] = useState(special?.message ?? '')
  const [color, setColor] = useState(special?.color ?? COLORS[0])
  const [keepPicture, setKeepPicture] = useState(true)
  const [crop, setCrop] = useState<Crop | null>(null)
  const { busy, error, run } = useAction()
  const oldPicture = keepPicture ? special?.picture_id : null

  // The browser keeps the file in memory until it is told that nobody needs it
  const source = crop?.image.src
  useEffect(() => () => void (source && URL.revokeObjectURL(source)), [source])

  return (
    <Dialog title={special ? 'Cambiar el día' : 'Día señalado'} onClose={onClose}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault()
          void run(async () => {
            await api.setSpecialDay(day, { title, message, color, keep_picture: keepPicture })
            if (crop) await api.setSpecialDayPicture(day, await cropToBlob(crop))
            await refresh()
            onClose()
          })
        }}
      >
        <Field label="Día">
          <select
            className={fieldClass}
            value={day}
            disabled={special !== undefined}
            onChange={(event) => setDay(event.target.value)}
          >
            {days.map((option) => (
              <option key={option} value={option} disabled={!special && isTaken(option)}>
                {formatDate(option, { weekday: 'long', day: 'numeric', month: 'long' })}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Título">
          <input
            className={fieldClass}
            required
            maxLength={40}
            placeholder="Nochebuena"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
        </Field>
        <Field label="Mensaje (opcional)">
          <textarea
            className={`${fieldClass} py-2`}
            rows={2}
            maxLength={500}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
          />
        </Field>
        <fieldset>
          <legend className="mb-1.5 text-muted">Color</legend>
          <div className="flex flex-wrap gap-2">
            {COLORS.map((option) => (
              <button
                key={option}
                type="button"
                aria-label={`Color ${option}`}
                aria-pressed={color === option}
                onClick={() => setColor(option)}
                className={`size-9 rounded ${color === option ? 'outline-2 outline-offset-2 outline-ink' : ''}`}
                style={{ backgroundColor: option }}
              />
            ))}
            <input
              type="color"
              aria-label="Otro color"
              title="Otro color"
              value={color}
              onChange={(event) => setColor(event.target.value)}
              className="size-9 cursor-pointer rounded border border-edge bg-ground p-1"
            />
          </div>
        </fieldset>
        <div className="flex flex-wrap items-start gap-4">
          {crop ? (
            <ImageCropper crop={crop} onChange={setCrop} />
          ) : (
            oldPicture && (
              <img src={pictureUrl(oldPicture)} alt="" className="h-[350px] w-[168px] rounded" />
            )
          )}
          <div className="flex grow basis-40 flex-col items-start gap-2">
            <label className="flex min-h-11 cursor-pointer items-center rounded border border-edge px-4 transition-colors focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent hover:bg-raised">
              {crop || oldPicture ? 'Cambiar la imagen' : 'Elegir una imagen'}
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  event.target.value = '' // to be able to choose the same one again
                  if (!file) return
                  void run(async () => {
                    setCrop({ image: await readImage(file), zoom: 1, x: 0.5, y: 0.5 })
                  })
                }}
              />
            </label>
            {(crop || oldPicture) && (
              <Button
                variant="danger"
                onClick={() => {
                  setCrop(null)
                  setKeepPicture(false)
                }}
              >
                Quitarla
              </Button>
            )}
            <p className="text-sm text-muted">
              {crop
                ? 'Arrástrala para colocarla. Se verá así en el calendario.'
                : 'Opcional. Sin imagen, el día sale con su color.'}
            </p>
          </div>
        </div>
        <ErrorText>{error}</ErrorText>
        <div className="flex gap-2">
          <Button type="submit" variant="primary" disabled={busy || !title.trim()}>
            {busy ? 'Guardando…' : 'Guardar'}
          </Button>
          <Button onClick={onClose}>Cancelar</Button>
        </div>
      </form>
    </Dialog>
  )
}
