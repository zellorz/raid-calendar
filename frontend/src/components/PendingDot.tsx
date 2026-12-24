/** Like an unread message: a date that this person has not answered yet. */
export default function PendingDot({ className = '' }: { className?: string }) {
  return (
    <span className={`block size-2.5 shrink-0 rounded-full bg-accent ${className}`}>
      <span className="sr-only">Sin responder</span>
    </span>
  )
}
