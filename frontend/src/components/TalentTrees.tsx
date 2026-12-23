import { useEffect, useState } from 'react'
import { iconUrl } from '../lib/api'
import type { SheetData, TalentTree } from '../lib/types'

type TreeTalent = {
  id: number
  name: string
  row: number
  column: number
  max: number
  icon: string
  needs: number[] | null // row and column of the talent it depends on
}
type ClassTrees = { name: string; talents: TreeTalent[] }[]
type Learned = Map<number, TalentTree['talents'][number]>

// Blizzard only says which talents someone has. Their place in the tree comes from here
const loadTrees = () =>
  import('../data/talents.json').then((file) => Object.values(file.default) as ClassTrees[])

/** The three talent trees of a class, like in the game, with the points of each build. */
export default function TalentTrees({ data }: { data: SheetData }) {
  const [classes, setClasses] = useState<ClassTrees[]>([])
  // The build in use goes first
  const builds = data.builds
    .filter((build) => build.trees.length > 0)
    .sort((a, b) => Number(b.is_active) - Number(a.is_active))
  const [selected, setSelected] = useState(0)

  useEffect(() => {
    let isCurrent = true
    loadTrees().then(
      (loaded) => isCurrent && setClasses(loaded),
      () => {}, // the page was opened before an update: there is a notice to reload
    )
    return () => {
      isCurrent = false
    }
  }, [])

  const build = builds[selected] ?? builds[0]
  if (!build) return <p className="text-soft">Blizzard no los ha dado.</p>
  const learned: Learned = new Map(
    build.trees.flatMap((tree) => tree.talents.map((talent) => [talent.id, talent])),
  )
  // By talent and not by the class written in the app, which could be wrong
  const trees = classes.find((candidate) =>
    candidate.some((tree) => tree.talents.some((talent) => learned.has(talent.id))),
  )
  const known = new Set(trees?.flatMap((tree) => tree.talents.map((talent) => talent.id)))
  const unknown = trees ? [...learned.values()].filter((talent) => !known.has(talent.id)) : []

  return (
    <>
      {builds.length > 1 && (
        <div className="mb-4 flex flex-wrap gap-2">
          {builds.map((option, index) => (
            <button
              key={index}
              type="button"
              aria-pressed={option === build}
              onClick={() => setSelected(index)}
              className={`min-h-11 rounded border px-4 ${option === build ? 'border-accent font-semibold' : 'border-edge text-soft hover:bg-raised'}`}
            >
              {option.is_active ? 'En uso:' : 'La otra spec:'}{' '}
              <span className="tabular-nums">
                {option.trees.map((tree) => `${tree.name} ${tree.points}`).join(', ')}
              </span>
            </button>
          ))}
        </div>
      )}
      <div className="grid gap-4 md:grid-cols-3">
        {trees?.map((tree) => (
          <Tree key={`${selected}-${tree.name}`} name={tree.name} talents={tree.talents} learned={learned} />
        ))}
      </div>
      {unknown.length > 0 && (
        <p className="mt-4 text-soft">
          También: {unknown.map((talent) => `${talent.name} ${talent.rank}`).join(', ')}
        </p>
      )}
    </>
  )
}

const CELL = 56 // px

function Tree({ name, talents, learned }: { name: string; talents: TreeTalent[]; learned: Learned }) {
  const [openId, setOpenId] = useState<number | null>(null)
  const rows = Math.max(...talents.map((talent) => talent.row)) + 1
  const points = talents.reduce((sum, talent) => sum + (learned.get(talent.id)?.rank ?? 0), 0)
  const open = talents.find((talent) => talent.id === openId)
  const middle = (position: number) => position * CELL + CELL / 2

  return (
    <section className="rounded border border-edge bg-ground p-4">
      <h3 className="mb-3 flex items-baseline justify-between gap-4">
        <span className={points > 0 ? 'font-semibold' : 'text-muted'}>{name}</span>
        <span className="font-display text-2xl leading-none font-semibold tabular-nums">{points}</span>
      </h3>
      <div className="relative mx-auto" style={{ width: CELL * 4, height: CELL * rows }}>
        <svg className="absolute inset-0 size-full" aria-hidden="true">
          {talents.map(
            (talent) =>
              talent.needs && (
                <line
                  key={talent.id}
                  x1={middle(talent.needs[1])}
                  y1={middle(talent.needs[0])}
                  x2={middle(talent.column)}
                  y2={middle(talent.row)}
                  strokeWidth="3"
                  className={learned.has(talent.id) ? 'stroke-accent' : 'stroke-edge'}
                />
              ),
          )}
        </svg>
        {talents.map((talent) => {
          const rank = learned.get(talent.id)?.rank ?? 0
          const border = rank === talent.max ? 'border-accent' : rank > 0 ? 'border-[#3ddc3d]' : 'border-edge'
          return (
            <button
              key={talent.id}
              type="button"
              title={talent.name}
              aria-label={`${talent.name}, ${rank} de ${talent.max}`}
              aria-expanded={talent.id === openId}
              onClick={() => setOpenId(talent.id === openId ? null : talent.id)}
              className={`absolute size-11 rounded border-2 bg-panel ${border} ${talent.id === openId ? 'outline-2 outline-offset-2 outline-ink' : ''}`}
              style={{ left: talent.column * CELL + 6, top: talent.row * CELL + 6 }}
            >
              <img
                src={iconUrl(talent.icon)}
                alt=""
                loading="lazy"
                className={`size-full rounded-xs ${rank > 0 ? '' : 'opacity-35 grayscale'}`}
              />
              {rank > 0 && (
                <span className="absolute -right-1.5 -bottom-1.5 rounded bg-ground px-1 text-xs font-semibold tabular-nums">
                  {rank}/{talent.max}
                </span>
              )}
            </button>
          )
        })}
      </div>
      {open && (
        <div className="mt-4 border-t border-line pt-3">
          <p className="font-semibold">
            {open.name}{' '}
            <span className="font-normal text-muted tabular-nums">
              {learned.get(open.id)?.rank ?? 0}/{open.max}
            </span>
          </p>
          <p className="text-soft">{learned.get(open.id)?.description ?? 'Sin puntos.'}</p>
        </div>
      )}
    </section>
  )
}
