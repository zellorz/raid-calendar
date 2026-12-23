import BossPortrait from '../components/BossPortrait'
import RaidScene from '../components/RaidScene'
import { Link } from '../components/ui'
import { BOSSES, bossSlug } from '../data/bosses'
import { RAIDS, raidSlug } from '../data/raids'
import type { AppData } from '../lib/context'
import { INSTANCE_TEXT } from '../lib/roster'
import type { Instance } from '../lib/types'

/** The guide: every raid with its bosses, without needing an event. */
export default function RaidsView({ slug, data }: { slug: string | null; data: AppData }) {
  const { instances } = data.meta
  const instance = instances.find((entry) => raidSlug(entry.slug) === slug) ?? instances[0]

  return (
    <>
      <h1 className="font-display text-4xl leading-none font-bold sm:text-5xl">Raids</h1>
      <nav aria-label="Raids" className="grid grid-cols-3 gap-2 sm:gap-4">
        {instances.map((entry) => (
          <RaidTab key={entry.slug} instance={entry} isCurrent={entry === instance} />
        ))}
      </nav>
      <Guide key={instance.slug} instance={instance} />
    </>
  )
}

function RaidTab({ instance, isCurrent }: { instance: Instance; isCurrent: boolean }) {
  return (
    <Link
      to={`/raids/${raidSlug(instance.slug)}`}
      current={isCurrent}
      className={`relative flex min-h-24 flex-col justify-end overflow-hidden rounded p-3 transition sm:min-h-36 sm:p-5 ${
        isCurrent ? '' : 'opacity-60 hover:opacity-100 focus-visible:opacity-100'
      }`}
    >
      <RaidScene instance={instance.slug} isBand />
      <span className="absolute inset-0 bg-linear-to-t from-panel via-panel/50 to-transparent" />
      {isCurrent && <span className="absolute inset-0 rounded border-2 border-accent" />}
      <strong
        className={`relative font-display text-xl leading-none font-semibold sm:text-3xl ${INSTANCE_TEXT[instance.slug]}`}
      >
        <span className="sm:hidden">{instance.short_name}</span>
        <span className="max-sm:hidden">{instance.name}</span>
      </strong>
      <span className="relative mt-1 text-sm sm:text-base">{instance.size} jugadores</span>
    </Link>
  )
}

function Guide({ instance }: { instance: Instance }) {
  const info = RAIDS[instance.slug]
  return (
    <>
      <section className="rounded bg-panel p-5 sm:p-6">
        <p className="text-lg leading-snug font-semibold text-pretty">{info.summary}</p>
        <dl className="mt-4 divide-y divide-line border-t border-line">
          {info.facts.map(([title, text]) => (
            <div key={title} className="gap-x-5 py-3 last:pb-0 sm:grid sm:grid-cols-[11rem_1fr]">
              <dt className="font-semibold text-accent">{title}</dt>
              <dd className="max-w-prose">{text}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section>
        <h2 className="mb-4 font-display text-3xl leading-none font-semibold">
          {instance.bosses.length === 1 ? 'El boss' : `Los ${instance.bosses.length} bosses`}
        </h2>
        <ul className="grid gap-3 lg:grid-cols-2">
          {instance.bosses.map((boss) => (
            <li key={boss}>
              <Link
                to={`/boss/${bossSlug(boss)}`}
                className="flex h-full items-center gap-4 rounded bg-panel p-3 transition-colors hover:bg-raised sm:p-4"
              >
                <BossPortrait
                  boss={boss}
                  className="size-16 shrink-0 rounded border border-edge sm:size-20"
                />
                <span className="min-w-0 grow">
                  <strong className="font-display text-2xl leading-tight font-semibold">{boss}</strong>
                  <span className="block text-sm text-muted">{BOSSES[boss]?.place}</span>
                  <span className="mt-1 block leading-snug text-soft">{BOSSES[boss]?.summary}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}
