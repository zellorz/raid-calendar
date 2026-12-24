import { addDays } from './dates'
import type { Schedule } from './types'

// The hours of a week count from the midnight of its Wednesday: 22 is Wednesday at 22:00, 25 is the
// 01:00 of that same night and 46 is Thursday at 22:00. The API uses the same numbers

export const HOURS = Array.from({ length: 16 }, (_, index) => index + 10) // from 10:00 to 02:00
export const DAYS = [0, 1, 2, 3, 4, 5, 6]

export const hourText = (hour: number) => `${String(hour % 24).padStart(2, '0')}:00`

/** The day of the calendar for an hour: at 01:00 we are still in the night before. */
export const dayOf = (hour: number) => Math.floor((hour - HOURS[0]) / 24)

/** "2026-12-26T01:00", to know if it has gone by. */
export const localMoment = (week: string, hour: number) =>
  `${addDays(week, Math.floor(hour / 24))}T${hourText(hour)}`

export const markedHours = (schedule: Schedule) => schedule.week ?? schedule.usual

export const isAvailable = (schedule: Schedule, hour: number) =>
  markedHours(schedule)?.includes(hour) ?? false

/** Only because of the usual week: nobody has said it about this one. */
export const isUsualOnly = (schedule: Schedule) => schedule.week === null

/** The hour of the grid where a raid starts, from "2026-12-25T22:30". */
export const hourOf = (week: string, local: string) =>
  Math.floor((Date.parse(`${local}Z`) - Date.parse(`${week}T00:00Z`)) / 3_600_000)

/** All the hours in the rectangle between two of them, like when choosing cells in a spreadsheet. */
export function hoursBetween(from: number, to: number): number[] {
  const [dayA, dayB] = [dayOf(from), dayOf(to)].sort((a, b) => a - b)
  const [hourA, hourB] = [from - dayOf(from) * 24, to - dayOf(to) * 24].sort((a, b) => a - b)
  return DAYS.filter((day) => day >= dayA && day <= dayB).flatMap((day) =>
    HOURS.filter((hour) => hour >= hourA && hour <= hourB).map((hour) => day * 24 + hour),
  )
}
