import type { Raid, Week } from './types'

const HOST = 'https://forever.warcraftlogs.com'

export const reportUrl = (code: string) => `${HOST}/reports/${code}`

/** Every log of a raid. First the ones that our numbers come from, and then the copies. */
export function raidLogs(raid: Raid, week: Week): string[] {
  const copies = week.outings
    .filter((outing) => outing.raid_id === raid.id)
    .flatMap((outing) => outing.reports.map(reportUrl))
  return [...new Set([...raid.log_urls, ...copies])]
}

/** The page in Warcraft Logs of someone from outside, who has no sheet here. It needs the full name,
 * and a guest added by hand can come without it. We don't know their ruleset: nearly all are pvp. */
export const guestLogsUrl = (name: string) =>
  name.trim().includes(' ') ? `${HOST}/character/eu/pvp/${encodeURIComponent(name.trim())}` : null
