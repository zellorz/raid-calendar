import type { Player } from '../lib/types'
import { NickForm } from './PlayerEditor'
import { Button, Dialog } from './ui'

type Props = {
  me: Player
  refresh: () => Promise<void>
  onLeave: () => void
  onClose: () => void
}

/** What each one can change about themselves. It opens from their name. */
export default function AccountDialog({ me, refresh, onLeave, onClose }: Props) {
  return (
    <Dialog title="Ajustes" onClose={onClose}>
      <div className="flex flex-col gap-6">
        <NickForm player={me} refresh={refresh} onSaved={onClose} />
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
          <Button variant="danger" onClick={onLeave}>No soy {me.name}</Button>
          <Button onClick={onClose}>Cerrar</Button>
        </div>
      </div>
    </Dialog>
  )
}
