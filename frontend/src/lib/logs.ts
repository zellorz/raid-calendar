const HOST = 'https://forever.warcraftlogs.com'

export const reportUrl = (code: string) => `${HOST}/reports/${code}`

/** The page in Warcraft Logs of someone from outside, who has no sheet here. It needs the full name,
 * and a guest added by hand can come without it. We don't know their ruleset: nearly all are pvp. */
export const guestLogsUrl = (name: string) =>
  name.trim().includes(' ') ? `${HOST}/character/eu/pvp/${encodeURIComponent(name.trim())}` : null
