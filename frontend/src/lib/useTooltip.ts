import { useEffect, useState, type PointerEvent as ReactPointerEvent } from 'react'

const isMouse = (event: { nativeEvent: Event }) =>
  (event.nativeEvent as PointerEvent).pointerType === 'mouse'

/** Texts that open over the page, one at a time. With a mouse it is enough to point at the thing, and
 * it goes away on leaving. On a phone, or with the keyboard, it opens and closes when pressed. */
export function useTooltip<Id>() {
  const [open, setOpen] = useState<Id | null>(null)

  useEffect(() => {
    if (open === null) return
    const onTap = (event: PointerEvent) => {
      if (!(event.target as Element).closest('[data-tooltip]')) setOpen(null)
    }
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(null)
    document.addEventListener('pointerdown', onTap)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onTap)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return {
    open,
    close: () => setOpen(null),
    /** For the button that opens it. */
    trigger: (id: Id) => ({
      'data-tooltip': true,
      'aria-expanded': open === id,
      onPointerEnter: (event: ReactPointerEvent) => isMouse(event) && setOpen(id),
      onPointerLeave: (event: ReactPointerEvent) => isMouse(event) && setOpen(null),
      onClick: (event: { nativeEvent: Event }) =>
        setOpen(open === id && !isMouse(event) ? null : id),
    }),
  }
}

/** The text never gets in the way of a mouse: what is behind can still be pointed at. */
export const tooltipBox =
  'absolute z-10 rounded border bg-[#121419] bg-linear-to-b from-white/8 to-transparent to-60% px-3.5 py-3 shadow-xl shadow-black/70 inset-ring inset-ring-white/6 transition duration-150 ease-out motion-reduce:transition-none pointer-fine:pointer-events-none starting:opacity-0'
