import { useState } from 'react'
import { useAction } from '../lib/useAction'
import DateTimeField from './DateTimeField'
import { Button, Dialog, ErrorText, Field, fieldClass } from './ui'

type Values = { starts_at: string; notes: string }

type Props = {
  initial: Values
  onSubmit: (values: Values) => Promise<unknown>
  onClose: () => void
}

export default function RaidForm(props: Props) {
  const [values, setValues] = useState(props.initial)
  const { busy, error, run } = useAction()

  return (
    <Dialog title="Editar raid" onClose={props.onClose}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault()
          void run(() => props.onSubmit(values))
        }}
      >
        <DateTimeField
          label="Día"
          value={values.starts_at}
          onChange={(starts_at) => setValues({ ...values, starts_at })}
        />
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
