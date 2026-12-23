import {
  useEffect,
  useState,
  type FocusEvent,
  type MouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'

// Safari doesn't say in a click what made it, but it does when the press starts
let lastPointer: string = 'keyboard'

/** Texts that open over the page, one at a time. With a mouse it is enough to point at the thing, and
 * it goes away on leaving. On a phone they open and close when tapped. */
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

  const toggle = (id: Id) => setOpen(open === id ? null : id)
  const pointing = (id: Id) => ({
    'data-tooltip': true,
    'aria-expanded': open === id,
    onPointerDown: (event: ReactPointerEvent) => {
      lastPointer = event.pointerType
    },
    onPointerEnter: (event: ReactPointerEvent) => event.pointerType === 'mouse' && setOpen(id),
    onPointerLeave: (event: ReactPointerEvent) => event.pointerType === 'mouse' && setOpen(null),
  })
  // The keyboard also makes clicks, but those have no detail
  const isKeyboard = (event: MouseEvent) => event.detail === 0

  return {
    open,
    close: () => setOpen(null),
    /** For a button that only opens the text. */
    trigger: (id: Id) => ({
      ...pointing(id),
      onClick: (event: MouseEvent) => {
        if (isKeyboard(event) || lastPointer !== 'mouse') toggle(id)
      },
    }),
    /** For a link: a click follows it, but a tap opens the text, which has to include the link. */
    link: (id: Id) => ({
      ...pointing(id),
      onClick: (event: MouseEvent) => {
        if (isKeyboard(event) || lastPointer === 'mouse') return
        event.preventDefault()
        toggle(id)
      },
      onFocus: (event: FocusEvent) => {
        if (!event.target.matches(':focus-visible')) return
        lastPointer = 'keyboard'
        setOpen(id)
      },
      // Not after a tap: it could be on the link inside the text, which would vanish under the finger
      onBlur: () => lastPointer === 'keyboard' && setOpen(null),
    }),
  }
}

/** The text never gets in the way of a mouse: what is behind can still be pointed at. */
export const tooltipBox =
  'absolute z-10 rounded border bg-[#121419] bg-linear-to-b from-white/8 to-transparent to-60% px-3.5 py-3 shadow-xl shadow-black/70 inset-ring inset-ring-white/6 transition duration-150 ease-out motion-reduce:transition-none pointer-fine:pointer-events-none starting:opacity-0'
