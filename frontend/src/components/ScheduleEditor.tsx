import { useEffect, useEffectEvent, useRef, useState, type KeyboardEvent } from 'react'
import { api } from '../lib/api'
import { addDays, formatDate, formatWeek } from '../lib/dates'
import { HOURS, dayOf, hourText, hoursBetween } from '../lib/schedule'
import type { Player, Schedule } from '../lib/types'
import { useAction } from '../lib/useAction'
import { DayName } from './AvailabilityMap'
import HourGrid from './HourGrid'
import { Button, ErrorText } from './ui'

type Props = {
  schedule: Schedule
  me: Player
  week: string
  isCurrent: boolean
  onChange: () => Promise<void>
}

type Stroke = { from: number; to: number; isOn: boolean }

/** The hours of the person using this browser. With a mouse they are painted by dragging; with a
 * finger, which has to be able to scroll, one by one or by whole days. It saves by itself. */
export default function ScheduleEditor({ schedule, me, week, isCurrent, onChange }: Props) {
  const [isUsual, setIsUsual] = useState(schedule.week === null)
  const [unsaved, setUnsaved] = useState<number[] | null>(null)
  const [stroke, setStroke] = useState<Stroke | null>(null)
  const { error, run } = useAction()
  const queue = useRef(Promise.resolve()) // one save after another, so the last one wins
  const latest = useRef<number[] | null>(null)

  const saved = (isUsual ? schedule.usual : (schedule.week ?? schedule.usual)) ?? []
  const hours = new Set(unsaved ?? saved)
  const shown = stroke ? paint(hours, stroke) : hours
  const weekName = isCurrent ? 'Esta semana' : 'Solo esa semana'

  function save(next: number[] | null) {
    latest.current = next
    setUnsaved(next)
    queue.current = queue.current.then(async () => {
      await run(async () => {
        if (next) await api.setSchedule(me.id, isUsual ? null : week, next)
        else await api.deleteSchedule(me.id, week)
        await onChange()
      })
      if (latest.current === next) setUnsaved(null)
    })
  }

  const apply = (done: Stroke) => save([...paint(hours, done)].sort((a, b) => a - b))

  // The button can be released anywhere, also out of the grid
  const finish = useEffectEvent(() => {
    if (stroke) apply(stroke)
    setStroke(null)
  })
  const isPainting = stroke !== null
  useEffect(() => {
    if (!isPainting) return
    const onUp = () => finish()
    window.addEventListener('pointerup', onUp)
    return () => window.removeEventListener('pointerup', onUp)
  }, [isPainting])

  function toggleDay(day: number) {
    const all = HOURS.map((hour) => day * 24 + hour)
    apply({ from: all[0], to: all[all.length - 1], isOn: !all.every((hour) => hours.has(hour)) })
  }

  /** The arrows move inside the grid, so the Tab key goes through it in one step. */
  function onKeyDown(event: KeyboardEvent, hour: number) {
    const step = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -24, ArrowRight: 24 }[event.key]
    if (!step) return
    event.preventDefault()
    const target = document.getElementById(`hour-${hour + step}`)
    target?.focus()
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <h2 className="font-display text-3xl leading-none font-semibold">Tu horario</h2>
        <div className="flex gap-2" role="group" aria-label="Qué semana cambias">
          {[true, false].map((usual) => (
            <Button
              key={String(usual)}
              aria-pressed={isUsual === usual}
              variant={isUsual === usual ? 'selected' : 'secondary'}
              disabled={unsaved !== null}
              onClick={() => setIsUsual(usual)}
            >
              {usual ? 'Mi semana normal' : weekName}
            </Button>
          ))}
        </div>
      </div>
      <div className="mt-2 mb-4 flex min-h-12 items-center gap-x-4">
        <p className="grow text-soft">{explain(schedule, isUsual, week, isCurrent)}</p>
        {!isUsual && schedule.week === null && schedule.usual !== null && (
          <Button variant="primary" className="shrink-0" onClick={() => save(saved)}>
            Igual que siempre
          </Button>
        )}
        {!isUsual && schedule.week !== null && (
          <Button className="shrink-0" onClick={() => save(null)}>Volver a la normal</Button>
        )}
      </div>
      <HourGrid
        label="Las horas en que estás disponible"
        day={(index) => {
          const day = addDays(week, index)
          const name = formatDate(day, { weekday: 'long' })
          return (
            <button
              type="button"
              title={`Todo el ${name}`}
              aria-label={`Marcar o quitar todo el ${name}`}
              onClick={() => toggleDay(index)}
              className="w-full rounded-sm hover:bg-raised"
            >
              {isUsual ? (
                <span className="flex min-h-12 items-center justify-center capitalize">
                  {formatDate(day, { weekday: 'short' })}
                </span>
              ) : (
                <DayName day={day} />
              )}
            </button>
          )
        }}
        cell={(hour) => {
          const isOn = shown.has(hour)
          return (
            <button
              id={`hour-${hour}`}
              type="button"
              tabIndex={hour === HOURS[0] ? 0 : -1}
              aria-pressed={isOn}
              aria-label={`${formatDate(addDays(week, dayOf(hour)), { weekday: 'long' })}, ${hourText(hour)}`}
              onPointerDown={(event) => {
                if (event.pointerType === 'touch' || event.button !== 0) return
                setStroke({ from: hour, to: hour, isOn: !isOn })
              }}
              onPointerEnter={() => stroke && setStroke({ ...stroke, to: hour })}
              onClick={(event) => {
                // The mouse has already painted it. This is for fingers and the keyboard
                const type = (event.nativeEvent as PointerEvent).pointerType
                if (type === 'touch' || event.detail === 0)
                  apply({ from: hour, to: hour, isOn: !isOn })
              }}
              onKeyDown={(event) => onKeyDown(event, hour)}
              className={`size-full rounded-xs ${
                isOn ? 'bg-yes hover:brightness-110' : 'bg-ground hover:bg-raised'
              }`}
            />
          )
        }}
      />
      <ErrorText>{error}</ErrorText>
    </div>
  )
}

function paint(hours: Set<number>, { from, to, isOn }: Stroke): Set<number> {
  const next = new Set(hours)
  for (const hour of hoursBetween(from, to)) {
    if (isOn) next.add(hour)
    else next.delete(hour)
  }
  return next
}

function explain(schedule: Schedule, isUsual: boolean, week: string, isCurrent: boolean): string {
  if (isUsual)
    return schedule.usual === null
      ? 'Marca cuándo estás disponible para una raid. Con hacerlo una vez, vale para todas las semanas.'
      : 'Vale para todas las semanas, menos las que cambies aparte.'
  if (schedule.week !== null)
    return isCurrent
      ? 'Esta semana tiene su propio horario.'
      : `La semana del ${formatWeek(week)} tiene su propio horario.`
  return schedule.usual === null
    ? 'Marca las horas solo para esta semana.'
    : 'De momento, tu semana normal. Confírmala, o cambia aquí lo que sea distinto.'
}

