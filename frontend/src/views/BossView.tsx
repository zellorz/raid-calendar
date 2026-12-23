import { useEffect, useState } from 'react'
import BossPortrait from '../components/BossPortrait'
import ItemTooltip from '../components/ItemTooltip'
import SiteLink from '../components/SiteLink'
import { Button, ErrorText, Link } from '../components/ui'
import { BOSSES, findBoss, guideUrl, type BossInfo } from '../data/bosses'
import { api } from '../lib/api'
import type { AppData } from '../lib/context'
import { formatDate, formatFight, toLocalInput } from '../lib/dates'
import { INSTANCE_TEXT, bossLogText } from '../lib/roster'
import { QUALITY_COLOR, itemUrl } from '../lib/sheet'
import type { Boss } from '../lib/types'
import { useTooltip } from '../lib/useTooltip'

const panel = 'rounded bg-panel p-5 sm:p-6'
const heading = 'font-display text-3xl leading-none font-semibold'
const QUALITIES = ['POOR', 'COMMON', 'UNCOMMON', 'RARE', 'EPIC', 'LEGENDARY']

/** How to beat a boss, how it has gone so far and what it drops. */
export default function BossView({ slug, data }: { slug: string; data: AppData }) {
  const name = findBoss(slug)
  if (!name) return <p className="text-soft">Ese boss no existe.</p>
  return <BossPage name={name} info={BOSSES[name]} data={data} />
}

function BossPage({ name, info, data }: { name: string; info: BossInfo; data: AppData }) {
  const instance = data.instances.get(info.instance)
  const guide = guideUrl(info)
  const [boss, setBoss] = useState<Boss | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api.getBoss(info.instance, name).then(setBoss, (caught: Error) => setError(caught.message))
  }, [info.instance, name])

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="flex items-center gap-4 sm:gap-6">
          <BossPortrait
            boss={name}
            className="size-20 shrink-0 rounded border-2 border-edge sm:size-28"
          />
          <div>
            <Link to="/progreso" className="text-accent underline">
              Progreso
            </Link>
            <h1 className="mt-1.5 font-display text-4xl leading-none font-bold text-balance sm:text-5xl">
              {name}
            </h1>
            <p className="mt-2 text-soft">
              <span className={`font-semibold ${INSTANCE_TEXT[info.instance]}`}>
                {instance?.name}
              </span>
              . {info.place}
            </p>
          </div>
        </div>
        {guide && (
          <SiteLink label="WoWF| Guides" url={guide} logo="/logos/wowfguides.png" color="#f2c53d" />
        )}
      </header>
      <ErrorText>{error}</ErrorText>

      <div className="grid items-start gap-6 lg:grid-cols-[3fr_2fr]">
        <section className={panel}>
          <h2 className={heading}>Cómo va</h2>
          <p className="mt-3 max-w-prose text-lg leading-snug font-semibold text-balance">
            {info.summary}
          </p>
          <p className="mt-2 max-w-prose text-soft">{info.who}</p>
          <dl className="mt-5 divide-y divide-line border-t border-line">
            {info.steps.map(([title, text]) => (
              <div key={title} className="gap-x-5 py-3 sm:grid sm:grid-cols-[11rem_1fr]">
                <dt className="font-semibold text-accent">{title}</dt>
                <dd>{text}</dd>
              </div>
            ))}
          </dl>
        </section>
        {boss && <History boss={boss} timezone={data.meta.timezone} />}
      </div>

      {guide && <Guide key={guide} url={guide} boss={name} />}
      {boss && <LootTable boss={boss} />}
    </>
  )
}

/** Their page inside ours. It is heavy, so it only loads when asked for, and a phone is too small for
 * a page inside another: there, the button of the top is better. */
function Guide({ url, boss }: { url: string; boss: string }) {
  const [isOpen, setIsOpen] = useState(false)
  return (
    <section className={`${panel} max-md:hidden`}>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div>
          <h2 className={heading}>La pelea en 3D</h2>
          <p className="mt-2 text-soft">
            Narrada paso a paso, en inglés. Es de{' '}
            <a
              href="https://www.wowfguides.com/"
              target="_blank"
              rel="noreferrer"
              className="text-accent underline"
            >
              WoWF Guides
            </a>
            .
          </p>
        </div>
        <Button variant={isOpen ? 'secondary' : 'primary'} onClick={() => setIsOpen(!isOpen)}>
          {isOpen ? 'Cerrar' : 'Verla aquí'}
        </Button>
      </div>
      {isOpen && (
        <iframe
          src={url}
          title={`Guía en 3D de ${boss}, de WoWF Guides`}
          allow="autoplay; fullscreen"
          className="mt-5 h-[80vh] w-full rounded border border-edge bg-ground"
        />
      )}
    </section>
  )
}

function History({ boss, timezone }: { boss: Boss; timezone: string }) {
  const kills = boss.raids.filter((raid) => raid.is_dead)
  const times = kills.map((raid) => raid.kill_seconds).filter((seconds) => seconds !== null)
  const wipes = boss.raids.reduce((total, raid) => total + (raid.wipes ?? 0), 0)
  const numbers = [
    { label: 'Kills', value: String(kills.length) },
    { label: 'Wipes', value: String(wipes) },
    { label: 'Récord', value: times.length > 0 ? formatFight(Math.min(...times)) : '—' },
  ]
  return (
    <section className={panel}>
      <h2 className={heading}>Con nosotros</h2>
      <dl className="mt-4 grid grid-cols-3 gap-3">
        {numbers.map(({ label, value }) => (
          <div key={label} className="flex flex-col-reverse gap-1 rounded bg-ground py-3 text-center">
            <dt className="text-sm text-soft">{label}</dt>
            <dd className="font-display text-3xl leading-none font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
      {boss.raids.length === 0 ? (
        <p className="mt-4 text-soft">Aún no lo hemos probado.</p>
      ) : (
        <ul className="mt-3">
          {boss.raids.map((raid) => (
            <li
              key={raid.raid_id}
              className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 border-b border-line py-1.5 last:border-b-0"
            >
              <Link to={`/raid/${raid.raid_id}`} className="text-accent underline">
                {formatDate(toLocalInput(raid.starts_at, timezone).slice(0, 10), {
                  weekday: 'short',
                  day: 'numeric',
                  month: 'short',
                })}
              </Link>
              <span className="text-soft">
                {raid.wipes === null
                  ? 'Muerto'
                  : bossLogText({ ...raid, boss: '', wipes: raid.wipes })}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

const GROUPS = {
  Cloth: 'Cloth',
  Leather: 'Leather',
  Mail: 'Mail',
  Plate: 'Plate',
  Weapons: 'Armas y manos',
  Other: 'Capas, joyas y trinkets',
}

function LootTable({ boss }: { boss: Boss }) {
  const tooltip = useTooltip<number>()
  return (
    <section className={panel}>
      <h2 className={heading}>Loot</h2>
      {boss.tier.length > 0 && (
        <p className="mt-3 text-soft">
          Suelta los tokens de <strong className="font-semibold text-accent">Tier 1</strong>:{' '}
          {boss.tier.join(', ')}.
        </p>
      )}
      {/* By kind of armor, so that each one goes straight to theirs */}
      <div className="mt-5 grid gap-x-6 gap-y-7 sm:grid-cols-2 lg:grid-cols-3">
        {Object.entries(GROUPS).map(([group, title]) => {
          const items = boss.loot.filter((item) => item.group === group)
          if (items.length === 0) return null
          return (
            <div key={group}>
              <h3 className="border-b border-line pb-2 font-display text-xl leading-none font-semibold">
                {title}
              </h3>
              <ul className="mt-1.5">
                {items.map((item) => (
                  <LootItem key={item.id} item={item} tooltip={tooltip} />
                ))}
              </ul>
            </div>
          )
        })}
      </div>
      <p className="mt-5 text-sm text-muted">
        En verde, a quién le ha tocado en nuestras raids. La lista puede no estar completa.
      </p>
    </section>
  )
}

type LootItemProps = {
  item: Boss['loot'][number]
  tooltip: ReturnType<typeof useTooltip<number>>
}

function LootItem({ item, tooltip }: LootItemProps) {
  const isOpen = tooltip.open === item.id
  const color = QUALITY_COLOR[QUALITIES[item.quality]]
  const winners = item.awards.map((award) => award.awarded_to).filter(Boolean)
  // Inside its group, "Cloth" says nothing new, but "Sword" does
  const details = [
    item.slot,
    item.group === 'Weapons' && item.kind !== item.slot && item.kind,
    item.level,
  ]
  return (
    <li className="relative">
      <a
        href={itemUrl(item.id)}
        target="_blank"
        rel="noreferrer"
        {...tooltip.link(item.id)}
        className={`-mx-2 flex min-h-14 items-center gap-3 rounded px-2 py-1.5 transition-colors ${isOpen ? 'bg-raised' : ''}`}
      >
        <span
          className="size-10 shrink-0 overflow-hidden rounded border-2 bg-ground"
          style={{ borderColor: color }}
        >
          {item.icon && <img src={item.icon} alt="" loading="lazy" className="size-full" />}
        </span>
        <span className="min-w-0 leading-tight">
          <span className="block font-semibold" style={{ color }}>
            {item.name}
          </span>
          <span className="block text-sm text-soft">{details.filter(Boolean).join(', ')}</span>
          {winners.length > 0 && (
            <span className="block text-sm text-[#3ddc3d]">{winners.join(', ')}</span>
          )}
        </span>
      </a>
      {isOpen && (
        <ItemTooltip
          item={item}
          color={color}
          onTap={tooltip.close}
          className="-inset-x-2 data-[side=bottom]:top-full data-[side=top]:bottom-full"
        />
      )}
    </li>
  )
}
