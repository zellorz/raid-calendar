export const DAY = 24 * 60 * 60 * 1000

/** Move a "2026-12-23" date by some days. It works in UTC, so clock changes don't matter. */
export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10)
}

/** Format a plain date, without a time. */
export function formatDate(date: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', ...options }).format(
    new Date(`${date}T00:00:00Z`),
  )
}

export function formatWeek(week: string): string {
  const end = addDays(week, 7)
  const sameMonth = week.slice(0, 7) === end.slice(0, 7)
  const month = { day: 'numeric', month: 'long' } as const
  return `${formatDate(week, sameMonth ? { day: 'numeric' } : month)} – ${formatDate(end, month)}`
}

/** "2026-12-26T21:30" in the group's time zone, the format of the date and time input. */
export function toLocalInput(moment: string, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('sv-SE', {
    timeZone,
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date(moment))
  return parts.replace(' ', 'T')
}

export const formatTime = (moment: string, timeZone: string) => toLocalInput(moment, timeZone).slice(11)

export function formatWhen(moment: string, timeZone: string): string {
  const day = formatDate(toLocalInput(moment, timeZone).slice(0, 10), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).replace(',', '')
  return `${day}, ${formatTime(moment, timeZone)}`
}

/** Column of a raid in its week: a "day" goes from 05:00 to 05:00, like the reset. */
export function dayIndex(moment: string, weekStart: string): number {
  return Math.floor((Date.parse(moment) - Date.parse(weekStart)) / DAY)
}

/** "2 d 5 h", "5 h 12 min" or "12 min". */
export function formatDuration(milliseconds: number): string {
  const minutes = Math.max(0, Math.ceil(milliseconds / 60_000))
  const [days, hours] = [Math.floor(minutes / 1440), Math.floor((minutes % 1440) / 60)]
  if (days > 0) return `${days} d ${hours} h`
  if (hours > 0) return `${hours} h ${minutes % 60} min`
  return `${minutes} min`
}

const relative = new Intl.RelativeTimeFormat('es-ES', { numeric: 'auto' })

/** "dentro de 3 días", "mañana" or "hace 2 horas". */
export function timeLeft(moment: string): string {
  const hours = (Date.parse(moment) - Date.now()) / 3_600_000
  if (Math.abs(hours) < 1) return relative.format(Math.round(hours * 60), 'minute')
  if (Math.abs(hours) < 24) return relative.format(Math.round(hours), 'hour')
  return relative.format(Math.round(hours / 24), 'day')
}

/** Length of a fight: 252 seconds are "4:12". */
export const formatFight = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`

/** A raid counts as finished five hours after it starts. */
export const isOver = (startsAt: string) => Date.now() > Date.parse(startsAt) + 5 * 60 * 60 * 1000

export const hasStarted = (startsAt: string) => Date.now() > Date.parse(startsAt)

/** What people type as a time: "21:30", "21.30", "2130" and "21" are all fine. Null if it is not. */
export function parseTime(text: string): string | null {
  const match = text.trim().match(/^(\d{1,2}?)[:.h]?(\d{2})?$/i)
  if (!match) return null
  const [hours, minutes] = [Number(match[1]), Number(match[2] ?? 0)]
  if (hours > 23 || minutes > 59) return null
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`
}

/** Days chosen in a week, each with its time. */
export type Dates = Record<string, string>

/** When most raids start, to not have to type it. */
export const USUAL_TIME = '22:00'

/** At 01:00 we are still in the night of the day before, like in the calendar. */
export const isLateTime = (time: string) => time < '05:00'

export const toDateTimes = (dates: Dates): string[] =>
  Object.entries(dates).map(([day, time]) => `${isLateTime(time) ? addDays(day, 1) : day}T${time}`)
