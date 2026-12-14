import type { FindingDetailResponse, ResolveFindingRequest } from '../../types/admin'

export interface ChangePreviewRow {
  field: string
  before: string
  after: string
  changeType: 'Modified' | 'Added' | 'Removed' | 'Verified Exception'
}

export interface ResolutionDraft {
  mode: 'resolve' | 'decision'
  decisionStatus?: 'VERIFIED_EXCEPTION' | 'DISTINCT_PAIR' | 'UNDER_REVIEW' | 'REOPEN'
  actionType: string
  reason: string
  payload: ResolveFindingRequest
  changes: ChangePreviewRow[]
  affectedRelationships: string[]
  validationError: string | null
  isDirty: boolean
}

export interface ResolverEditorProps {
  detail: FindingDetailResponse
  draft: ResolutionDraft
  onChange: (next: ResolutionDraft) => void
}
