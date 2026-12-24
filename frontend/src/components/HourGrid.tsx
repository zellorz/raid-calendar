import type { ReactNode } from 'react'
import { DAYS, HOURS, hourText } from '../lib/schedule'

type Props = { label: string; day: (day: number) => ReactNode; cell: (hour: number) => ReactNode }

/** A week by hours: a column for each day and a row for each hour. */
export default function HourGrid({ label, day, cell }: Props) {
  return (
    <div
      role="group"
      aria-label={label}
      className="grid grid-cols-[2.75rem_repeat(7,minmax(0,1fr))] gap-0.5 select-none"
    >
      <span />
      {DAYS.map((index) => (
        <div key={index} className="mb-1">
          {day(index)}
        </div>
      ))}
      {HOURS.map((hour) => (
        <div key={hour} className="contents">
          <span className="pr-2 text-right text-sm leading-6 text-muted tabular-nums pointer-coarse:leading-9">
            {hourText(hour)}
          </span>
          {DAYS.map((index) => (
            <div key={index} className="h-6 pointer-coarse:h-9">
              {cell(index * 24 + hour)}
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}
