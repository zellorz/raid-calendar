import { bossLogText } from '../lib/roster'
import type { BossLog, Instance } from '../lib/types'

type Props = {
  instance: Instance
  kills: string[]
  earlier: string[] // killed in an earlier part: shown, but not editable here
  logs: BossLog[]
  disabled?: boolean
  onChange?: (kills: string[]) => void // without it, the list is only for reading
}

export default function BossList({ instance, kills, earlier, logs, disabled, onChange }: Props) {
  const pending = instance.bosses.filter((boss) => !earlier.includes(boss))
  const isAll = pending.every((boss) => kills.includes(boss))

  return (
    <>
      {onChange && pending.length > 1 && (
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
          const log = logs.find((entry) => entry.boss === boss)
          const isDead = isEarlier || kills.includes(boss)
          const result = isEarlier ? 'otro día' : log ? bossLogText(log) : isDead ? 'muerto' : null
          const text = (
            <span className="flex min-w-0 grow flex-wrap justify-between gap-x-4">
              <span className={isDead ? 'text-muted line-through' : 'font-semibold'}>{boss}</span>
              {result && <span className="text-soft">{result}</span>}
            </span>
          )
          return (
            <li key={boss} className="border-b border-line last:border-b-0">
              {onChange ? (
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
                  {text}
                </label>
              ) : (
                <div className="flex min-h-11 items-center">{text}</div>
              )}
            </li>
          )
        })}
      </ul>
    </>
  )
}
