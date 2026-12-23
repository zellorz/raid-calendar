import type { InstanceSlug } from '../lib/types'

/** What to know before going in. Checked in several guides in December 2026. */
export type RaidInfo = {
  summary: string
  facts: [string, string][]
}

export const RAIDS: Record<InstanceSlug, RaidInfo> = {
  barrow_deeps: {
    summary: 'La prisión bajo Mount Hyjal donde los night elves encerraron a Illidan 10.000 años.',
    facts: [
      ['Entradas', 'Mount Hyjal (70, 62), Winterspring (50, 47) o al final de la dungeon Blackmaw Hold, en Azshara.'],
      ['Acceso', 'Sin attunement: basta con ser 60.'],
      ["Puerta de Vord'anaar", 'Los últimos bosses están detrás. La abre quien lleve el Brooch of the Wardens, que se consigue con reputación de The Watchers.'],
      ['Orden', 'Los cinco primeros, como queráis. Cuál pilla más cerca depende de la entrada.'],
    ],
  },
  hyjal_summit: {
    summary: 'La cima de Mount Hyjal, junto a Nordrassil. No tiene nada que ver con la raid de Burning Crusade.',
    facts: [
      ['Entrada', 'Mount Hyjal (89, 32), al este de la cima.'],
      ['Acceso', 'Sin attunement ni llave: basta con ser 60.'],
      ['Orden', 'Un boss en la entrada, tres alas en el orden que queráis y los tres del final.'],
    ],
  },
  onyxias_lair: {
    summary: 'La única raid que vuelve de Classic. Un solo boss, pero hacen falta 40.',
    facts: [
      ['Entrada', 'Dustwallow Marsh (56, 71), en Wyrmbog.'],
      ['Acceso', 'Cada uno necesita su Drakefire Amulet en las bolsas, no en el banco. Sale de una cadena de quests larga.'],
    ],
  },
}

export const raidSlug = (instance: InstanceSlug) => instance.replaceAll('_', '-')
