import { useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { MAX_ZOOM, fullSize, keepInside, type Crop } from '../lib/crop'

type Props = { crop: Crop; onChange: (crop: Crop) => void }

const FRAME = { width: 168, height: 350 }
const STEP = 10 // pixels, with the arrows

/** Choose which part of a picture is seen: it is dragged inside the frame and made bigger. */
export default function ImageCropper({ crop, onChange }: Props) {
  const last = useRef<{ x: number; y: number } | null>(null)
  const full = fullSize(crop, FRAME.width, FRAME.height)

  const move = (x: number, y: number) =>
    onChange(keepInside({ ...crop, x: crop.x - x / full.width, y: crop.y - y / full.height }))

  function onPointerMove(event: PointerEvent) {
    if (!last.current) return
    move(event.clientX - last.current.x, event.clientY - last.current.y)
    last.current = { x: event.clientX, y: event.clientY }
  }

  function onKeyDown(event: KeyboardEvent) {
    const steps: Record<string, [number, number]> = {
      ArrowLeft: [STEP, 0],
      ArrowRight: [-STEP, 0],
      ArrowUp: [0, STEP],
      ArrowDown: [0, -STEP],
    }
    if (!steps[event.key]) return
    event.preventDefault()
    move(...steps[event.key])
  }

  return (
    <div className="flex flex-col gap-3">
      <div
        role="application"
        tabIndex={0}
        aria-label="Recorte de la imagen. Muévela con las flechas."
        className="relative cursor-grab touch-none overflow-hidden rounded border border-edge active:cursor-grabbing"
        style={FRAME}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId)
          last.current = { x: event.clientX, y: event.clientY }
        }}
        onPointerMove={onPointerMove}
        onPointerUp={() => (last.current = null)}
        onPointerCancel={() => (last.current = null)}
        onKeyDown={onKeyDown}
      >
        <img
          src={crop.image.src}
          alt=""
          draggable={false}
          className="absolute max-w-none"
          style={{
            width: full.width,
            height: full.height,
            left: FRAME.width / 2 - crop.x * full.width,
            top: FRAME.height / 2 - crop.y * full.height,
          }}
        />
      </div>
      <label className="flex items-center gap-2 text-sm text-muted" style={{ width: FRAME.width }}>
        Zoom
        <input
          type="range"
          min={1}
          max={MAX_ZOOM}
          step={0.01}
          value={crop.zoom}
          onChange={(event) => onChange(keepInside({ ...crop, zoom: Number(event.target.value) }))}
          className="min-w-0 grow accent-accent"
        />
      </label>
    </div>
  )
}
