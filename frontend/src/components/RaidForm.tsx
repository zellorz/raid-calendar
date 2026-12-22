import { useState } from 'react'
import type { Instance, InstanceSlug } from '../lib/types'
import { useAction } from '../lib/useAction'
import { Button, Dialog, ErrorText, Field, fieldClass } from './ui'

type Values = { instance: InstanceSlug; starts_at: string; notes: string }

type Props = {
  title: string
  instances: Instance[]
  initial: Values
  lockInstance?: boolean
  onSubmit: (values: Values) => Promise<unknown>
  onClose: () => void
}

export default function RaidForm(props: Props) {
  const [values, setValues] = useState(props.initial)
  const { busy, error, run } = useAction()

  return (
    <Dialog title={props.title} onClose={props.onClose}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault()
          void run(() => props.onSubmit(values))
        }}
      >
        {!props.lockInstance && (
          <Field label="Raid">
            <select
              className={fieldClass}
              value={values.instance}
              onChange={(event) =>
                setValues({ ...values, instance: event.target.value as InstanceSlug })
              }
            >
              {props.instances.map((instance) => (
                <option key={instance.slug} value={instance.slug}>
                  {instance.name} ({instance.size})
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Día y hora">
          <input
            type="datetime-local"
            className={fieldClass}
            value={values.starts_at}
            onChange={(event) => setValues({ ...values, starts_at: event.target.value })}
            required
          />
        </Field>
        <Field label="Notas (opcional)">
          <textarea
            className={`${fieldClass} py-2`}
            rows={3}
            maxLength={1000}
            value={values.notes}
            onChange={(event) => setValues({ ...values, notes: event.target.value })}
          />
        </Field>
        <ErrorText>{error}</ErrorText>
        <div className="flex gap-2">
          <Button type="submit" variant="primary" disabled={busy}>
            Guardar
          </Button>
          <Button onClick={props.onClose}>Cancelar</Button>
        </div>
      </form>
    </Dialog>
  )
}
