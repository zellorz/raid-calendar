/** Something new, like in the menus of a game: a date that this person has not answered yet. */
export default function PendingDot({ className = '' }: { className?: string }) {
  return (
    <span className={`block size-2 shrink-0 rounded-full bg-[#ffe9a3] shadow-[0_0_4px_1px_#ffd95e,0_0_10px_2px_#f2c53d99] ${className}`}>
      <span className="sr-only">Sin responder</span>
    </span>
  )
}
