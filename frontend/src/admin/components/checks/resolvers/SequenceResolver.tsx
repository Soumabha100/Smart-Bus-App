import { useState } from 'react'
import { ArrowDown, ArrowUp, CheckCircle2, GripVertical } from 'lucide-react'
import type { RouteStopInput } from '../../../types/admin'
import type { ResolverEditorProps } from '../resolutionTypes'

interface SeqRow {
  uid: string
  oldSeq: number
  newSeq: number
  stopId: string
  stopName: string
  pickupAllowed: boolean
  dropoffAllowed: boolean
}

function buildRows(detail: ResolverEditorProps['detail'], draft: ResolverEditorProps['draft']): SeqRow[] {
  const ordered = detail.relationships.orderedStops ?? []
  if (draft.payload.routeStops && draft.payload.routeStops.length > 0) {
    const nameMap = new Map(ordered.map((r) => [String(r.stop_id), String(r.stop_name ?? r.stop_id)]))
    return draft.payload.routeStops.map((s, idx) => ({
      uid: `draft-${idx}-${s.stopId}`,
      oldSeq: idx + 1,
      newSeq: idx + 1,
      stopId: s.stopId,
      stopName: nameMap.get(s.stopId) ?? s.stopId,
      pickupAllowed: s.pickupAllowed,
      dropoffAllowed: s.dropoffAllowed,
    }))
  }
  return ordered.map((r, idx) => ({
    uid: `seq-${String(r.id ?? idx)}-${String(r.stop_id)}`,
    oldSeq: Number(r.stop_sequence),
    newSeq: idx + 1,
    stopId: String(r.stop_id),
    stopName: String(r.stop_name ?? r.stop_id),
    pickupAllowed: r.pickup_allowed !== false,
    dropoffAllowed: r.dropoff_allowed !== false,
  }))
}

export function SequenceResolver({ detail, draft, onChange }: ResolverEditorProps) {
  const [rows, setRows] = useState<SeqRow[]>(() => buildRows(detail, draft))

  const pushChanges = (nextRows: SeqRow[]) => {
    const renumbered = nextRows.map((r, idx) => ({ ...r, newSeq: idx + 1 }))
    setRows(renumbered)
    const routeStops: RouteStopInput[] = renumbered.map((r) => ({
      stopSequence: r.newSeq,
      stopId: r.stopId,
      pickupAllowed: r.pickupAllowed,
      dropoffAllowed: r.dropoffAllowed,
    }))
    const changedRows = renumbered.filter((r) => r.oldSeq !== r.newSeq)
    onChange({
      ...draft,
      mode: 'resolve',
      actionType: 'SAVE_ROUTE_STOPS',
      payload: {
        ...draft.payload,
        actionType: 'SAVE_ROUTE_STOPS',
        expectedRevision: detail.revision,
        routeStops,
      },
      changes: [
        {
          field: 'Sequence Continuity',
          before: `${renumbered.length} stops (${changedRows.length} non-consecutive numbers)`,
          after: `Strict consecutive 1..${renumbered.length}`,
          changeType: 'Modified',
        },
      ],
      affectedRelationships: [
        'Preserves existing boarding/drop-off flags and repeated circular stop occurrences.',
        'Master records in public.bus_stops are untouched.',
      ],
      validationError: renumbered.length === 0 ? 'Route must contain at least one stop.' : null,
      isDirty: true,
    })
  }

  const move = (from: number, to: number) => {
    if (to < 0 || to >= rows.length || from === to) return
    const copy = [...rows]
    const [picked] = copy.splice(from, 1)
    copy.splice(to, 0, picked)
    pushChanges(copy)
  }

  const normalizeNow = () => pushChanges(rows)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E5E3DF] bg-[#FBF9F5] px-4 py-3">
        <div className="text-[13px] text-[#44474E]">
          Review current sequence numbers alongside proposed consecutive numbering starting at <strong>1</strong>.
        </div>
        <button
          type="button"
          onClick={normalizeNow}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B2341] px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-[#0B2341]/90"
        >
          <CheckCircle2 className="h-3.5 w-3.5" />
          Apply 1..{rows.length} Normalization
        </button>
      </div>

      <div className="max-h-[340px] overflow-y-auto rounded-xl border border-[#E5E3DF] bg-white">
        <table className="w-full border-collapse text-left text-[13px]">
          <thead className="sticky top-0 bg-[#F5F3EF] text-[11.5px] font-bold uppercase tracking-wider text-[#44474E] border-b border-[#E5E3DF]">
            <tr>
              <th className="px-3.5 py-2.5">Old #</th>
              <th className="px-3.5 py-2.5">New #</th>
              <th className="px-3.5 py-2.5">Stop</th>
              <th className="px-3.5 py-2.5">Flags</th>
              <th className="px-3.5 py-2.5 text-right">Reorder</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EFECE7]">
            {rows.map((r, idx) => (
              <tr key={r.uid} className={r.oldSeq !== r.newSeq ? 'bg-[#FFFBF7]' : ''}>
                <td className="px-3.5 py-2.5 font-mono text-[12px] text-[#92400E]">{r.oldSeq}</td>
                <td className="px-3.5 py-2.5">
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#0B2341] text-[11.5px] font-bold text-white">
                    {r.newSeq}
                  </span>
                </td>
                <td className="px-3.5 py-2.5">
                  <div className="flex items-center gap-2">
                    <GripVertical className="h-3.5 w-3.5 text-[#44474E]" />
                    <div>
                      <div className="font-semibold text-[#000D21]">{r.stopName}</div>
                      <div className="font-mono text-[11px] text-[#44474E]">{r.stopId}</div>
                    </div>
                  </div>
                </td>
                <td className="px-3.5 py-2.5 text-[12px] text-[#44474E]">
                  {r.pickupAllowed ? 'Board' : 'No Board'} · {r.dropoffAllowed ? 'Drop' : 'No Drop'}
                </td>
                <td className="px-3.5 py-2.5 text-right space-x-1">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => move(idx, idx - 1)}
                    className="rounded border border-[#DEDCD7] bg-white p-1 disabled:opacity-40"
                    aria-label="Move stop up"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === rows.length - 1}
                    onClick={() => move(idx, idx + 1)}
                    className="rounded border border-[#DEDCD7] bg-white p-1 disabled:opacity-40"
                    aria-label="Move stop down"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
