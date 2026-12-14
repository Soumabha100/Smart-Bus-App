import { useQuery } from '@tanstack/react-query'
import { dataChecksApi } from '../api/dataChecksApi'

export const dataChecksQueryKeys = {
  all: ['admin', 'data-checks'] as const,
  summary: () => [...dataChecksQueryKeys.all, 'summary'] as const,
  findings: (checkId: string, q: string, status: string, page: number, size: number) =>
    [...dataChecksQueryKeys.all, 'findings', checkId, q, status, page, size] as const,
  findingDetail: (checkId: string, findingKey: string) =>
    [...dataChecksQueryKeys.all, 'finding-detail', checkId, findingKey] as const,
  history: (checkId: string, page: number, size: number) =>
    [...dataChecksQueryKeys.all, 'history', checkId, page, size] as const,
}

export function useDataChecksSummary() {
  return useQuery({
    queryKey: dataChecksQueryKeys.summary(),
    queryFn: ({ signal }) => dataChecksApi.runAllChecks(signal),
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  })
}

export function useCheckFindings(
  checkId: string,
  options: { q: string; status: string; page: number; size: number; enabled: boolean },
) {
  return useQuery({
    queryKey: dataChecksQueryKeys.findings(
      checkId,
      options.q,
      options.status,
      options.page,
      options.size,
    ),
    queryFn: ({ signal }) =>
      dataChecksApi.listFindings(
        checkId,
        { q: options.q, status: options.status, page: options.page, size: options.size },
        signal,
      ),
    enabled: options.enabled,
    placeholderData: (prev) => prev,
    refetchOnWindowFocus: false,
  })
}

export function useFindingDetail(checkId: string | null, findingKey: string | null) {
  return useQuery({
    queryKey: dataChecksQueryKeys.findingDetail(checkId ?? '', findingKey ?? ''),
    queryFn: ({ signal }) => dataChecksApi.getFindingDetail(checkId!, findingKey!, signal),
    enabled: Boolean(checkId && findingKey),
    refetchOnWindowFocus: false,
  })
}

export function useResolutionHistory(
  options: { checkId?: string; page: number; size: number; enabled: boolean },
) {
  return useQuery({
    queryKey: dataChecksQueryKeys.history(options.checkId ?? '', options.page, options.size),
    queryFn: ({ signal }) =>
      dataChecksApi.listHistory(
        { checkId: options.checkId, page: options.page, size: options.size },
        signal,
      ),
    enabled: options.enabled,
    placeholderData: (prev) => prev,
    refetchOnWindowFocus: false,
  })
}
