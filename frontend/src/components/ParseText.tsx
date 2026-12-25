import { parseColor, parseText } from '../lib/roster'

/** The parse of a kill, in the color that Warcraft Logs gives it. */
export default function ParseText({ percent, isShort }: { percent: number | null; isShort?: boolean }) {
  return (
    <span className="font-semibold" style={{ color: parseColor(percent) }}>
      {isShort ? (percent === null ? '–' : Math.floor(percent)) : parseText(percent)}
    </span>
  )
}
