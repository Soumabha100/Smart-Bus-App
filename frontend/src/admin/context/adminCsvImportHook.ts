import { createContext, useContext } from 'react'
import type { CsvRowEditablePatch } from '../components/CsvStagedBusCard'
import type { CsvBusImportRow, CsvHeaderMap, CsvRowAction } from '../utils/csvBusParser'
import type { CatalogOperatorOption, CatalogStopOption } from '../utils/smartBusAutoAssign'

export type DuplicateCheckStatus = 'idle' | 'checking' | 'verified' | 'error'

export interface CsvImportSummary {
  addReady: number
  replaceReady: number
  readyTotal: number
  skipCount: number
  savedCount: number
  failedCount: number
  validationBlocked: number
  dbMatchedCount: number
  exactConflictCount: number
  inCsvDuplicateCount: number
  totalConflicts: number
}

export interface CsvToastNotice {
  id: number
  title: string
  subtitle: string
  variant: 'countdown' | 'cleared'
}

export interface AdminCsvImportContextValue {
  filename: string | null
  headerMap: CsvHeaderMap | null
  rows: CsvBusImportRow[]
  duplicateCheckStatus: DuplicateCheckStatus
  duplicateCheckError: string | null
  importing: boolean
  progress: { done: number; total: number }
  autoClearSecondsLeft: number | null
  completionToast: CsvToastNotice | null
  viewAllOpen: boolean
  setViewAllOpen: (open: boolean) => void
  summary: CsvImportSummary
  loadCsvContent: (
    name: string,
    text: string,
    catalogOperators: CatalogOperatorOption[],
    catalogStops: CatalogStopOption[],
  ) => void
  clearCsv: (announce?: boolean) => void
  cancelAutoClear: () => void
  dismissToast: () => void
  runDuplicateScan: (targetRows?: CsvBusImportRow[]) => Promise<void>
  changeRowAction: (rowIndex: number, action: CsvRowAction) => void
  toggleRowExpand: (rowIndex: number) => void
  updateRowFields: (
    rowIndex: number,
    patch: CsvRowEditablePatch,
    catalogOperators: CatalogOperatorOption[],
  ) => void
  changeRowStopsText: (
    rowIndex: number,
    rawText: string,
    catalogStops: CatalogStopOption[],
  ) => void
  selectRowCatalogStop: (rowIndex: number, stopIdx: number, stop: CatalogStopOption) => void
  selectRowCreateNewStop: (rowIndex: number, stopIdx: number) => void
  bulkResolveDbMatches: (mode: 'replace' | 'skip') => void
  runBatchImport: (onlyFailed?: boolean) => Promise<void>
}

export const AdminCsvImportContext = createContext<AdminCsvImportContextValue | null>(null)

export function useAdminCsvImport(): AdminCsvImportContextValue {
  const ctx = useContext(AdminCsvImportContext)
  if (!ctx) {
    throw new Error('useAdminCsvImport must be used inside AdminCsvImportProvider')
  }
  return ctx
}
