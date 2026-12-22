import { createContext } from 'react'
import type { SheetSummary } from './types'

/** Short sheets by character ID. In a context because names appear in every corner of the app. */
export const SheetsContext = createContext<{ isEnabled: boolean; byId: Map<number, SheetSummary> }>({
  isEnabled: false,
  byId: new Map(),
})
