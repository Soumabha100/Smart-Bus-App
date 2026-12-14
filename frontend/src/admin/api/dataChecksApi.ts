import { adminRequest } from './adminApi'
import type {
  DataChecksReport,
  FindingDetailResponse,
  PagedFindingsResponse,
  PagedResolutionHistoryResponse,
  ResolutionDecisionRequest,
  ResolutionOutcomeResponse,
  ResolveFindingRequest,
} from '../types/admin'

export const dataChecksApi = {
  runAllChecks(signal?: AbortSignal): Promise<DataChecksReport> {
    return adminRequest<DataChecksReport>('/checks', { signal })
  },

  listFindings(
    checkId: string,
    params: { q?: string; status?: string; page?: number; size?: number },
    signal?: AbortSignal,
  ): Promise<PagedFindingsResponse> {
    const sp = new URLSearchParams()
    if (params.q?.trim()) sp.set('q', params.q.trim())
    if (params.status && params.status !== 'ALL') sp.set('status', params.status)
    sp.set('page', String(params.page ?? 0))
    sp.set('size', String(params.size ?? 10))
    return adminRequest<PagedFindingsResponse>(
      `/checks/${encodeURIComponent(checkId)}/findings?${sp.toString()}`,
      { signal },
    )
  },

  getFindingDetail(
    checkId: string,
    findingKey: string,
    signal?: AbortSignal,
  ): Promise<FindingDetailResponse> {
    const sp = new URLSearchParams({ findingKey })
    return adminRequest<FindingDetailResponse>(
      `/checks/${encodeURIComponent(checkId)}/finding?${sp.toString()}`,
      { signal },
    )
  },

  recordDecision(
    checkId: string,
    findingKey: string,
    body: ResolutionDecisionRequest,
  ): Promise<ResolutionOutcomeResponse> {
    const sp = new URLSearchParams({ findingKey })
    return adminRequest<ResolutionOutcomeResponse>(
      `/checks/${encodeURIComponent(checkId)}/finding/decision?${sp.toString()}`,
      { method: 'POST', body },
    )
  },

  resolveFinding(
    checkId: string,
    findingKey: string,
    body: ResolveFindingRequest,
  ): Promise<ResolutionOutcomeResponse> {
    const sp = new URLSearchParams({ findingKey })
    return adminRequest<ResolutionOutcomeResponse>(
      `/checks/${encodeURIComponent(checkId)}/finding/resolve?${sp.toString()}`,
      { method: 'POST', body },
    )
  },

  revalidateFinding(checkId: string, findingKey: string): Promise<ResolutionOutcomeResponse> {
    const sp = new URLSearchParams({ findingKey })
    return adminRequest<ResolutionOutcomeResponse>(
      `/checks/${encodeURIComponent(checkId)}/finding/revalidate?${sp.toString()}`,
      { method: 'POST' },
    )
  },

  listHistory(
    params: { checkId?: string; page?: number; size?: number },
    signal?: AbortSignal,
  ): Promise<PagedResolutionHistoryResponse> {
    const sp = new URLSearchParams()
    if (params.checkId) sp.set('checkId', params.checkId)
    sp.set('page', String(params.page ?? 0))
    sp.set('size', String(params.size ?? 15))
    return adminRequest<PagedResolutionHistoryResponse>(`/checks/history?${sp.toString()}`, { signal })
  },
}
