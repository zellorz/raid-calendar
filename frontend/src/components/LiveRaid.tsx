import { api } from '../lib/api'
import type { Raid } from '../lib/types'
import { useAction } from '../lib/useAction'
import LiveLabel from './LiveLabel'
import { Button, ErrorText } from './ui'

type Props = { raid: Raid; refresh: () => Promise<void>; className?: string }

/** For a raid that is going on now. It ends by itself, but nobody has to wait for that. */
export default function LiveRaid({ raid, refresh, className = '' }: Props) {
  const { busy, error, run } = useAction()
  return (
    <div className={`rounded border border-accent/70 bg-accent/5 px-4 py-3 ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p>
          <LiveLabel className="font-semibold" />
          <span className="block text-sm text-soft">Se cierra sola tras 1 hora sin pulls.</span>
        </p>
        <Button
          disabled={busy}
          onClick={() =>
            void run(async () => {
              await api.closeRaid(raid.id)
              await refresh()
            })
          }
        >
          Hemos acabado
        </Button>
      </div>
      <ErrorText>{error}</ErrorText>
    </div>
  )
}
