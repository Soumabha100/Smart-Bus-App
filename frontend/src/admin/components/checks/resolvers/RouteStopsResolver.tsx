import { useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, GripVertical, Plus, Search, Trash2 } from 'lucide-react'
import type { RouteStopInput } from '../../../types/admin'
import type { ResolverEditorProps } from '../resolutionTypes'

interface TimelineRow extends RouteStopInput {
  uid: string
  stopName: string
  locality: string
  district: string
}

function buildInitialRows(props: ResolverEditorProps): TimelineRow[] {
  const catalogMap = new Map<string, Record<string, unknown>>()
  for (const s of props.detail.relationships.catalogStops ?? []) {
    catalogMap.set(String(s.stop_id), s)
  }
  for (const s of props.detail.relationships.orderedStops ?? []) {
    catalogMap.set(String(s.stop_id), s)
  }

  if (props.draft.payload.routeStops && props.draft.payload.routeStops.length > 0) {
    return props.draft.payload.routeStops.map((st, idx) => {
      const meta = catalogMap.get(st.stopId)
      return {
        ...st,
        uid: `draft-${idx}-${st.stopId}`,
        stopName: String(meta?.stop_name ?? st.stopId),
        locality: String(meta?.locality ?? ''),
        district: String(meta?.district ?? ''),
      }
    })
  }

  return (props.detail.relationships.orderedStops ?? []).map((row, idx) => ({
    uid: `db-${String(row.id ?? idx)}-${String(row.stop_id)}`,
    stopSequence: idx + 1,
    stopId: String(row.stop_id),
    pickupAllowed: row.pickup_allowed !== false,
    dropoffAllowed: row.dropoff_allowed !== false,
    stopName: String(row.stop_name ?? row.stop_id),
    locality: String(row.locality ?? ''),
    district: String(row.district ?? ''),
  }))
}

export function RouteStopsResolver(props: ResolverEditorProps) {
  const { detail, draft, onChange } = props
  const [rows, setRows] = useState<TimelineRow[]>(() => buildInitialRows(props))
  const [stopQuery, setStopQuery] = useState('')
  const [dragIdx, setDragIdx] = useState<number | null>(null)
  const uidCounterRef = useRef(1)

  const catalogStops = useMemo(
    () => detail.relationships.catalogStops ?? [],
    [detail.relationships.catalogStops],
  )

  const filteredCatalog = useMemo(() => {
    const q = stopQuery.trim().toLowerCase()
    const list = q
      ? catalogStops.filter(
          (s) =>
            String(s.stop_name ?? '').toLowerCase().includes(q) ||
            String(s.stop_id ?? '').toLowerCase().includes(q) ||
            String(s.locality ?? '').toLowerCase().includes(q) ||
            String(s.district ?? '').toLowerCase().includes(q),
        )
      : catalogStops
    return list.slice(0, 30)
  }, [catalogStops, stopQuery])

  const commitRows = (nextRows: TimelineRow[]) => {
    const normalized = nextRows.map((r, idx) => ({ ...r, stopSequence: idx + 1 }))
    setRows(normalized)
    const routeStopsPayload: RouteStopInput[] = normalized.map((r) => ({
      stopSequence: r.stopSequence,
      stopId: r.stopId,
      pickupAllowed: r.pickupAllowed,
      dropoffAllowed: r.dropoffAllowed,
    }))
    const origCount = (detail.relationships.orderedStops ?? []).length
    onChange({
      ...draft,
      mode: 'resolve',
      actionType: 'SAVE_ROUTE_STOPS',
      payload: {
        ...draft.payload,
        actionType: 'SAVE_ROUTE_STOPS',
        expectedRevision: detail.revision,
        routeStops: routeStopsPayload,
      },
      changes: [
        {
          field: 'Ordered Route Stops',
          before: `${origCount} ordered stops`,
          after: `${normalized.length} consecutive stops (1..${normalized.length})`,
          changeType: origCount === 0 ? 'Added' : 'Modified',
        },
        ...(normalized.length > 0
          ? [
              {
                field: 'Terminal Sequence',
                before: origCount === 0 ? 'Empty' : 'Previous ordering',
                after: `${normalized[0].stopName} → ${normalized[normalized.length - 1].stopName}`,
                changeType: 'Modified' as const,
              },
            ]
          : []),
      ],
      affectedRelationships: [
        'Updates public.bus_route_stops strictly inside an atomic route-locked transaction.',
        'Master records in public.bus_stops are never deleted when removing a stop from this route.',
      ],
      validationError:
        normalized.length === 0 ? 'Add at least one stop to save the ordered route timeline.' : null,
      isDirty: true,
    })
  }

  const addStop = (stop: Record<string, unknown>) => {
    uidCounterRef.current += 1
    const next: TimelineRow = {
      uid: `added-${uidCounterRef.current}-${String(stop.stop_id)}`,
      stopSequence: rows.length + 1,
      stopId: String(stop.stop_id),
      pickupAllowed: true,
      dropoffAllowed: true,
      stopName: String(stop.stop_name ?? stop.stop_id),
      locality: String(stop.locality ?? ''),
      district: String(stop.district ?? ''),
    }
    commitRows([...rows, next])
  }

  const moveRow = (from: number, to: number) => {
    if (to < 0 || to >= rows.length || from === to) return
    const copy = [...rows]
    const [picked] = copy.splice(from, 1)
    copy.splice(to, 0, picked)
    commitRows(copy)
  }

  const removeRow = (uid: string) => {
    commitRows(rows.filter((r) => r.uid !== uid))
  }

  const toggleFlag = (uid: string, field: 'pickupAllowed' | 'dropoffAllowed') => {
    commitRows(rows.map((r) => (r.uid === uid ? { ...r, [field]: !r[field] } : r)))
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Left: Search & Add Existing Master Stops */}
      <div className="lg:col-span-5 rounded-xl border border-[#E5E3DF] bg-[#FBF9F5] p-4 space-y-3">
        <div>
          <h4 className="text-[13.5px] font-bold text-[#000D21]">Add Master Stops to Timeline</h4>
          <p className="text-[12px] text-[#44474E]">
            Origin: <span className="font-semibold">{String(detail.primaryRecord.origin_stop_name ?? detail.primaryRecord.origin_stop_id)}</span>{' '}
            → Destination:{' '}
            <span className="font-semibold">{String(detail.primaryRecord.destination_stop_name ?? detail.primaryRecord.destination_stop_id)}</span>
          </p>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#44474E]" />
          <input
            type="search"
            value={stopQuery}
            onChange={(e) => setStopQuery(e.target.value)}
            placeholder="Search stops by name, ID, locality, or district..."
            className="h-10 w-full rounded-lg border border-[#DEDCD7] bg-white pl-9 pr-3 text-[13px] text-[#000D21] focus:border-[#0B2341] focus:outline-none"
          />
        </div>

        <div className="max-h-[320px] overflow-y-auto space-y-1.5 pr-1">
          {filteredCatalog.map((stop) => (
            <div
              key={String(stop.stop_id)}
              className="flex items-center justify-between gap-2 rounded-lg border border-[#E5E3DF] bg-white px-3 py-2"
            >
              <div className="min-w-0">
                <div className="text-[13px] font-semibold text-[#000D21] truncate">
                  {String(stop.stop_name)}
                </div>
                <div className="text-[11.5px] text-[#44474E] truncate">
                  <span className="font-mono">{String(stop.stop_id)}</span> ·{' '}
                  {String(stop.locality ?? '')}, {String(stop.district ?? '')}
                </div>
              </div>
              <button
                type="button"
                onClick={() => addStop(stop)}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#0B2341] px-2.5 py-1 text-[12px] font-semibold text-[#0B2341] hover:bg-[#0B2341] hover:text-white transition-colors"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Stop
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Right: Ordered Vertical Stop Timeline */}
      <div className="lg:col-span-7 rounded-xl border border-[#E5E3DF] bg-white p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h4 className="text-[13.5px] font-bold text-[#000D21]">
              Ordered Route Timeline ({rows.length} stops)
            </h4>
            <p className="text-[12px] text-[#44474E]">
              Drag handles or use Move Up/Down buttons. Repeated circular visits are preserved cleanly.
            </p>
          </div>
        </div>

        {rows.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#DEDCD7] bg-[#FBF9F5] px-4 py-8 text-center text-[13px] text-[#44474E]">
            No ordered stops in timeline yet. Search and click <strong>Add Stop</strong> on the left.
          </div>
        ) : (
          <div className="max-h-[360px] overflow-y-auto space-y-2 pr-1">
            {rows.map((row, idx) => (
              <div
                key={row.uid}
                draggable
                onDragStart={() => setDragIdx(idx)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (dragIdx !== null) moveRow(dragIdx, idx)
                  setDragIdx(null)
                }}
                onDragEnd={() => setDragIdx(null)}
                className={`flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 rounded-xl border p-2.5 transition-all ${
                  dragIdx === idx
                    ? 'border-[#0B2341] bg-[#0B2341]/5 shadow-md'
                    : 'border-[#E5E3DF] bg-[#FBF9F5] hover:bg-white'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="cursor-grab text-[#44474E] hover:text-[#0B2341]"
                    title="Drag to reorder"
                  >
                    <GripVertical className="h-4 w-4" />
                  </span>
                  <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#0B2341] text-[12px] font-bold text-white">
                    {row.stopSequence}
                  </span>
                  <div className="min-w-0">
                    <div className="text-[13px] font-bold text-[#000D21] truncate">{row.stopName}</div>
                    <div className="font-mono text-[11px] text-[#44474E] truncate">
                      {row.stopId}
                      {row.district ? ` · ${row.district}` : ''}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 ml-auto">
                  <label className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[#000D21]">
                    <input
                      type="checkbox"
                      checked={row.pickupAllowed}
                      onChange={() => toggleFlag(row.uid, 'pickupAllowed')}
                      className="rounded border-[#DEDCD7] text-[#0B2341]"
                    />
                    Board
                  </label>
                  <label className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[#000D21]">
                    <input
                      type="checkbox"
                      checked={row.dropoffAllowed}
                      onChange={() => toggleFlag(row.uid, 'dropoffAllowed')}
                      className="rounded border-[#DEDCD7] text-[#0B2341]"
                    />
                    Drop
                  </label>
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveRow(idx, idx - 1)}
                    aria-label={`Move ${row.stopName} up`}
                    className="rounded-md border border-[#DEDCD7] bg-white p-1 text-[#0B2341] disabled:opacity-40 hover:bg-[#F5F3EF]"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === rows.length - 1}
                    onClick={() => moveRow(idx, idx + 1)}
                    aria-label={`Move ${row.stopName} down`}
                    className="rounded-md border border-[#DEDCD7] bg-white p-1 text-[#0B2341] disabled:opacity-40 hover:bg-[#F5F3EF]"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeRow(row.uid)}
                    aria-label={`Remove ${row.stopName} from route`}
                    className="rounded-md border border-[#BA1A1A]/25 bg-white p-1 text-[#BA1A1A] hover:bg-[#BA1A1A]/10"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
