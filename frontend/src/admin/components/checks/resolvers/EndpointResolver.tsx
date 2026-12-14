import { useState } from 'react'
import { ArrowRight, GitCommitHorizontal, ListOrdered } from 'lucide-react'
import { RouteStopsResolver } from './RouteStopsResolver'
import type { ResolverEditorProps } from '../resolutionTypes'

type EndpointMode = 'ALIGN_ENDPOINTS' | 'EDIT_TIMELINE'

export function EndpointResolver(props: ResolverEditorProps) {
  const { detail, draft, onChange } = props
  const comparison = (detail.extra.endpointComparison ?? {}) as Record<string, unknown>

  const [mode, setMode] = useState<EndpointMode>(
    draft.actionType === 'SAVE_ROUTE_STOPS' ? 'EDIT_TIMELINE' : 'ALIGN_ENDPOINTS',
  )
  const [originStopId, setOriginStopId] = useState(
    draft.payload.originStopId ??
      String(comparison.firstSequenceStopId ?? comparison.storedOriginStopId ?? ''),
  )
  const [destinationStopId, setDestinationStopId] = useState(
    draft.payload.destinationStopId ??
      String(comparison.lastSequenceStopId ?? comparison.storedDestinationStopId ?? ''),
  )

  const syncEndpointFields = (orig: string, dest: string) => {
    setOriginStopId(orig)
    setDestinationStopId(dest)
    onChange({
      ...draft,
      mode: 'resolve',
      actionType: 'ALIGN_ENDPOINTS',
      payload: {
        ...draft.payload,
        actionType: 'ALIGN_ENDPOINTS',
        expectedRevision: detail.revision,
        originStopId: orig,
        destinationStopId: dest,
      },
      changes: [
        {
          field: 'Origin Terminal Stop ID',
          before: String(comparison.storedOriginStopId ?? '—'),
          after: orig || '—',
          changeType: 'Modified',
        },
        {
          field: 'Destination Terminal Stop ID',
          before: String(comparison.storedDestinationStopId ?? '—'),
          after: dest || '—',
          changeType: 'Modified',
        },
      ],
      affectedRelationships: [
        'Aligns origin_stop_id and destination_stop_id on public.bus_routes.',
        'Preserves circular/bidirectional ordered stop sequence.',
      ],
      validationError:
        !orig.trim() || !dest.trim() ? 'Both origin and destination stop IDs are required.' : null,
      isDirty: true,
    })
  }

  return (
    <div className="space-y-4">
      {/* Stored vs Ordered Comparison */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        <div className="rounded-xl border border-[#E5E3DF] bg-[#FBF9F5] p-4 space-y-2 text-[13px]">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#92400E]">
            Stored Route Metadata (public.bus_routes)
          </div>
          <div className="flex items-center gap-2 font-semibold text-[#000D21]">
            <span>{String(comparison.storedOriginStopName ?? comparison.storedOriginStopId ?? '—')}</span>
            <ArrowRight className="h-3.5 w-3.5 text-[#44474E]" />
            <span>{String(comparison.storedDestinationStopName ?? comparison.storedDestinationStopId ?? '—')}</span>
          </div>
          <div className="font-mono text-[11.5px] text-[#44474E]">
            {String(comparison.storedOriginStopId ?? '—')} → {String(comparison.storedDestinationStopId ?? '—')}
          </div>
        </div>

        <div className="rounded-xl border border-[#E5E3DF] bg-[#FBF9F5] p-4 space-y-2 text-[13px]">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#00522C]">
            Ordered Stop Timeline Terminals (First → Last)
          </div>
          <div className="flex items-center gap-2 font-semibold text-[#000D21]">
            <span>{String(comparison.firstSequenceStopName ?? comparison.firstSequenceStopId ?? '—')}</span>
            <ArrowRight className="h-3.5 w-3.5 text-[#44474E]" />
            <span>{String(comparison.lastSequenceStopName ?? comparison.lastSequenceStopId ?? '—')}</span>
          </div>
          <div className="font-mono text-[11.5px] text-[#44474E]">
            {String(comparison.firstSequenceStopId ?? '—')} → {String(comparison.lastSequenceStopId ?? '—')}
          </div>
        </div>
      </div>

      {/* Mode Switch */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => {
            setMode('ALIGN_ENDPOINTS')
            syncEndpointFields(
              String(comparison.firstSequenceStopId ?? originStopId),
              String(comparison.lastSequenceStopId ?? destinationStopId),
            )
          }}
          className={`flex items-center gap-2 rounded-xl border p-3 text-left text-[13px] font-bold ${
            mode === 'ALIGN_ENDPOINTS'
              ? 'border-[#0B2341] bg-[#0B2341] text-white'
              : 'border-[#E5E3DF] bg-white text-[#000D21]'
          }`}
        >
          <GitCommitHorizontal className="h-4 w-4 shrink-0" />
          <span>Update Stored Endpoints to Match Timeline</span>
        </button>

        <button
          type="button"
          onClick={() => setMode('EDIT_TIMELINE')}
          className={`flex items-center gap-2 rounded-xl border p-3 text-left text-[13px] font-bold ${
            mode === 'EDIT_TIMELINE'
              ? 'border-[#0B2341] bg-[#0B2341] text-white'
              : 'border-[#E5E3DF] bg-white text-[#000D21]'
          }`}
        >
          <ListOrdered className="h-4 w-4 shrink-0" />
          <span>Correct Ordered Route Timeline Instead</span>
        </button>
      </div>

      {mode === 'ALIGN_ENDPOINTS' ? (
        <div className="rounded-xl border border-[#E5E3DF] bg-white p-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-[12.5px] font-semibold text-[#000D21] mb-1">
              Origin Stop ID
            </label>
            <input
              type="text"
              value={originStopId}
              onChange={(e) => syncEndpointFields(e.target.value, destinationStopId)}
              className="h-10 w-full rounded-lg border border-[#DEDCD7] bg-[#FBF9F5] px-3 font-mono text-[13px]"
            />
          </div>
          <div>
            <label className="block text-[12.5px] font-semibold text-[#000D21] mb-1">
              Destination Stop ID
            </label>
            <input
              type="text"
              value={destinationStopId}
              onChange={(e) => syncEndpointFields(originStopId, e.target.value)}
              className="h-10 w-full rounded-lg border border-[#DEDCD7] bg-[#FBF9F5] px-3 font-mono text-[13px]"
            />
          </div>
        </div>
      ) : (
        <RouteStopsResolver {...props} />
      )}
    </div>
  )
}
