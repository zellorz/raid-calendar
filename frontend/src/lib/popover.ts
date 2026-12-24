const GAP = 6
const MARGIN = 12 // to the edges of the window

/** Put a popup right under something or over it, wherever there is more room. It belongs to the page,
 * so it moves with the scroll, but it never makes the page longer. */
export function placePopup(popup: HTMLElement, anchor: DOMRect, minWidth: number): void {
  const page = document.documentElement
  const width = Math.min(Math.max(anchor.width, minWidth), page.clientWidth - 2 * MARGIN)
  const left = Math.max(MARGIN, Math.min(anchor.left, page.clientWidth - MARGIN - width))
  popup.style.width = `${width}px`
  popup.style.left = `${window.scrollX + left}px`
  const below = window.innerHeight - anchor.bottom - GAP - MARGIN
  const above = anchor.top - GAP - MARGIN
  popup.style.maxHeight = ''
  const isBelow = popup.scrollHeight <= below || below >= above
  popup.style.maxHeight = `${isBelow ? below : above}px`
  const top = isBelow ? anchor.bottom + GAP : anchor.top - GAP - popup.offsetHeight
  popup.style.top = `${window.scrollY + top}px`
}

export const popupBox =
  'absolute inset-auto m-0 overflow-y-auto rounded border border-edge bg-[#121419] bg-linear-to-b from-white/8 to-transparent to-60% p-4 text-ink shadow-xl shadow-black/70 transition-opacity duration-150 motion-reduce:transition-none starting:opacity-0'
