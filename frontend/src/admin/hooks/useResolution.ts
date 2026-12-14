import { useMutation, useQueryClient } from '@tanstack/react-query'
import { dataChecksApi } from '../api/dataChecksApi'
import { dataChecksQueryKeys } from './useDataChecks'
import type {
  ResolutionDecisionRequest,
  ResolutionOutcomeResponse,
  ResolveFindingRequest,
} from '../types/admin'

export function useResolution() {
  const queryClient = useQueryClient()

  const invalidateAfterResolution = async (checkId: string, findingKey: string) => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: dataChecksQueryKeys.summary() }),
      queryClient.invalidateQueries({ queryKey: ['admin-data-checks'] }),
      queryClient.invalidateQueries({ queryKey: [...dataChecksQueryKeys.all, 'findings', checkId] }),
      queryClient.invalidateQueries({
        queryKey: dataChecksQueryKeys.findingDetail(checkId, findingKey),
      }),
      queryClient.invalidateQueries({ queryKey: [...dataChecksQueryKeys.all, 'history'] }),
      queryClient.invalidateQueries({ queryKey: ['admin-overview'] }),
      queryClient.invalidateQueries({ queryKey: ['admin-services'] }),
      queryClient.invalidateQueries({ queryKey: ['admin-operators'] }),
      queryClient.invalidateQueries({ queryKey: ['admin-routes'] }),
      queryClient.invalidateQueries({ queryKey: ['admin-stops'] }),
      queryClient.invalidateQueries({ queryKey: ['admin-stops-scan'] }),
      queryClient.invalidateQueries({ queryKey: ['admin-cities'] }),
      queryClient.invalidateQueries({ queryKey: ['admin-cities-scan'] }),
      queryClient.invalidateQueries({ queryKey: ['admin-activity'] }),
      queryClient.invalidateQueries({ queryKey: ['admin-all-metadata'] }),
    ])
  }

  const resolveMutation = useMutation<
    ResolutionOutcomeResponse,
    Error,
    { checkId: string; findingKey: string; payload: ResolveFindingRequest }
  >({
    mutationFn: ({ checkId, findingKey, payload }) =>
      dataChecksApi.resolveFinding(checkId, findingKey, payload),
    onSuccess: async (_res, vars) => {
      await invalidateAfterResolution(vars.checkId, vars.findingKey)
    },
  })

  const decisionMutation = useMutation<
    ResolutionOutcomeResponse,
    Error,
    { checkId: string; findingKey: string; payload: ResolutionDecisionRequest }
  >({
    mutationFn: ({ checkId, findingKey, payload }) =>
      dataChecksApi.recordDecision(checkId, findingKey, payload),
    onSuccess: async (_res, vars) => {
      await invalidateAfterResolution(vars.checkId, vars.findingKey)
    },
  })

  const revalidateMutation = useMutation<
    ResolutionOutcomeResponse,
    Error,
    { checkId: string; findingKey: string }
  >({
    mutationFn: ({ checkId, findingKey }) =>
      dataChecksApi.revalidateFinding(checkId, findingKey),
    onSuccess: async (_res, vars) => {
      await invalidateAfterResolution(vars.checkId, vars.findingKey)
    },
  })

  return {
    resolveMutation,
    decisionMutation,
    revalidateMutation,
    isPending:
      resolveMutation.isPending ||
      decisionMutation.isPending ||
      revalidateMutation.isPending,
  }
}
