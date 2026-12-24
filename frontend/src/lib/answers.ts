import type { Status } from './types'

// The color of each answer, everywhere in the website
export const ANSWERS: Record<Status, { label: string; text: string; border: string; on: string }> = {
  yes: {
    label: 'Voy',
    text: 'text-yes',
    border: 'border-yes',
    on: 'border-yes bg-yes text-ground',
  },
  maybe: {
    label: 'Quizá',
    text: 'text-accent',
    border: 'border-accent',
    on: 'border-accent bg-accent text-ground',
  },
  no: {
    label: 'No voy',
    text: 'text-no',
    border: 'border-no',
    on: 'border-no bg-no text-ground',
  },
}
