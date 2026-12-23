import type { Instance } from '../lib/types'

type Props = {
  instance: Instance
  kills: string[]
  earlier: string[] // killed in an earlier part: shown, but not editable here
  disabled: boolean
  onChange: (kills: string[]) => void
}

/** To say by hand what died, when there is no log. */
export default function BossList({ instance, kills, earlier, disabled, onChange }: Props) {
  const pending = instance.bosses.filter((boss) => !earlier.includes(boss))
  const isAll = pending.every((boss) => kills.includes(boss))

  return (
    <>
      {pending.length > 1 && (
        <button
          type="button"
          disabled={disabled}
          className="min-h-11 text-accent underline disabled:opacity-50"
          onClick={() => onChange(isAll ? [] : pending)}
        >
          {isAll ? 'Desmarcar todos' : 'Marcar todos'}
        </button>
      )}
      <ul>
        {instance.bosses.map((boss) => {
          const isEarlier = earlier.includes(boss)
          const isDead = isEarlier || kills.includes(boss)
          return (
            <li key={boss} className="border-b border-line last:border-b-0">
              <label
                className={`flex min-h-11 items-center gap-3 ${isEarlier ? '' : 'cursor-pointer'}`}
              >
                <input
                  type="checkbox"
                  className="size-5 shrink-0 accent-accent"
                  checked={isDead}
                  disabled={disabled || isEarlier}
                  onChange={() =>
                    onChange(isDead ? kills.filter((kill) => kill !== boss) : [...kills, boss])
                  }
                />
                <span className={isDead ? 'text-muted line-through' : 'font-semibold'}>{boss}</span>
                {isEarlier && <span className="ml-auto text-soft">otro día</span>}
              </label>
            </li>
          )
        })}
      </ul>
    </>
  )
}
