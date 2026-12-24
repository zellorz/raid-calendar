import { api } from '../lib/api'
import type { Raid } from '../lib/types'
import { useAction } from '../lib/useAction'
import { Button, ErrorText } from './ui'

/** For the admin: the group will not go on this week, although there are bosses alive. */
export default function FinishButton({ raid, refresh }: { raid: Raid; refresh: () => Promise<void> }) {
  const { busy, error, run } = useAction()

  function finish() {
    const question =
      '¿Dar esta raid por acabada esta semana? Si quedan fechas para seguir, se quitan de la semana y de Discord. Podrás reabrirla.'
    if (!window.confirm(question)) return
    void run(async () => {
      await api.finishRaid(raid.id)
      await refresh()
    })
  }

  return (
    <div className="flex flex-col gap-2">
      <Button className="self-start" disabled={busy} onClick={finish}>
        Dar por acabada
      </Button>
      <ErrorText>{error}</ErrorText>
    </div>
  )
}
