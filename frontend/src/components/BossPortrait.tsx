import { useState } from 'react'
import { BOSSES } from '../data/bosses'

/** The face of a boss, or its initials if we don't have it. */
export default function BossPortrait({ boss, className = '' }: { boss: string; className?: string }) {
  const [hasPicture, setHasPicture] = useState(true)
  const id = BOSSES[boss]?.id
  if (!id || !hasPicture)
    return (
      <span
        aria-hidden="true"
        className={`flex items-center justify-center bg-raised font-display text-2xl font-semibold text-soft ${className}`}
      >
        {boss
          .split(' ')
          .filter((word) => /^[A-Z]/.test(word))
          .slice(0, 2)
          .map((word) => word[0])
          .join('')}
      </span>
    )
  return (
    <img
      src={`/bosses/${id}.jpg`}
      alt=""
      loading="lazy"
      className={`object-cover ${className}`}
      onError={() => setHasPicture(false)}
    />
  )
}
