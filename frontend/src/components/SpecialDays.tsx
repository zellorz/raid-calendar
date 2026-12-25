import { useLayoutEffect, useRef, useState } from 'react'
import { api, pictureUrl } from '../lib/api'
import type { AppData } from '../lib/context'
import { formatDate } from '../lib/dates'
import { placePopup, popupBox } from '../lib/popover'
import type { SpecialDay } from '../lib/types'
import { useAction } from '../lib/useAction'
import SpecialDayDialog from './SpecialDayDialog'
import { Button, ErrorText } from './ui'

/** The picture of a special day, dark at the bottom to read what goes over it. */
export function SpecialDayPicture({ special }: { special: SpecialDay }) {
  const { color, picture_id: picture } = special
  return (
    <span className="absolute inset-0" style={{ backgroundColor: color }}>
      {picture && (
        <img src={pictureUrl(picture)} alt="" className="absolute size-full object-cover" />
      )}
      <span
        className="absolute inset-0"
        style={{
          background: `linear-gradient(to top, color-mix(in oklab, ${color} 45%, #0b0c0e), transparent 40%)`,
        }}
      />
    </span>
  )
}

type Props = { special: SpecialDay | undefined; anchor: DOMRect | null; data: AppData; onClose: () => void }

/** What a special day says, over the page. The admin can change it from here. */
export default function SpecialDayPopup({ special, anchor, data, onClose }: Props) {
  const popup = useRef<HTMLDivElement>(null)
  const [editing, setEditing] = useState<SpecialDay | null>(null)
  const { busy, error, run } = useAction()

  useLayoutEffect(() => {
    if (!popup.current || !anchor) return
    popup.current.showPopover()
    placePopup(popup.current, anchor, 384)
  }, [anchor])

  async function remove() {
    if (!special || !window.confirm(`¿Borrar "${special.title}"?`)) return
    await run(async () => {
      await api.deleteSpecialDay(special.day)
      await data.refresh()
      onClose()
    })
  }

  return (
    <>
      <div
        ref={popup}
        popover="auto"
        onToggle={(event) => event.newState === 'closed' && onClose()}
        className={popupBox}
      >
        {special && (
          <div className="flex gap-4">
            {special.picture_id && (
              <img
                src={pictureUrl(special.picture_id)}
                alt=""
                className="h-64 shrink-0 rounded-sm"
              />
            )}
            <div className="flex min-w-0 grow flex-col">
              <p className="text-soft first-letter:uppercase">
                {formatDate(special.day, { weekday: 'long', day: 'numeric', month: 'long' }).replace(
                  ',',
                  '',
                )}
              </p>
              <h3 className="font-display text-3xl leading-tight font-semibold wrap-break-word">
                {special.title}
              </h3>
              <span className="mt-1 mb-3 h-1 w-12" style={{ backgroundColor: special.color }} />
              <p className="wrap-anywhere whitespace-pre-line">{special.message}</p>
              {data.meta.is_admin && (
                <div className="mt-auto flex flex-wrap gap-2 pt-4">
                  <Button onClick={() => setEditing(special)}>Editar</Button>
                  <Button variant="danger" disabled={busy} onClick={() => void remove()}>
                    Borrar
                  </Button>
                </div>
              )}
              <ErrorText>{error}</ErrorText>
            </div>
          </div>
        )}
      </div>
      {editing && (
        <SpecialDayDialog data={data} special={editing} onClose={() => setEditing(null)} />
      )}
    </>
  )
}
