import { useState } from 'react'
import { CheckCircle2, Clock, Edit3, GitMerge, ShieldAlert } from 'lucide-react'
import type { StopSnapshot } from '../../../types/admin'
import type { ResolverEditorProps } from '../resolutionTypes'

type DupAction =
  | 'KEEP_BOTH_DISTINCT'
  | 'EDIT_A'
  | 'EDIT_B'
  | 'LEAVE_UNDER_REVIEW'
  | 'MERGE_STOPS'

export function DuplicateStopResolver({ detail, draft, onChange }: ResolverEditorProps) {
  const stopA = detail.duplicateA as StopSnapshot
  const stopB = detail.duplicateB as StopSnapshot
  const isOwner = detail.isOwner

  const [action, setAction] = useState<DupAction>('KEEP_BOTH_DISTINCT')
  const [survivingSide, setSurvivingSide] = useState<'A' | 'B'>('A')
  const [mergeFieldSource, setMergeFieldSource] = useState<{
    stopName: 'A' | 'B'
    locality: 'A' | 'B'
    district: 'A' | 'B'
    coords: 'A' | 'B'
  }>({ stopName: 'A', locality: 'A', district: 'A', coords: 'A' })
  const [localReason, setLocalReason] = useState(draft.reason)
  const [editFields, setEditFields] = useState({
    stopName: '',
    locality: '',
    district: '',
    latitude: '',
    longitude: '',
  })

  const selectAction = (
    nextAction: DupAction,
    survSide: 'A' | 'B',
    fields = editFields,
    reasonText = localReason,
    mergePrefs = mergeFieldSource,
  ) => {
    setAction(nextAction)
    if (nextAction === 'KEEP_BOTH_DISTINCT') {
      onChange({
        ...draft,
        mode: 'decision',
        decisionStatus: 'DISTINCT_PAIR',
        actionType: 'KEEP_BOTH_DISTINCT',
        reason: reasonText,
        payload: { ...draft.payload, actionType: 'KEEP_BOTH_DISTINCT', reason: reasonText },
        changes: [
          {
            field: 'Duplicate Pair Classification',
            before: 'Flagged Probable Duplicate Pair',
            after: `Distinct Valid Stops (${stopA.stopId} & ${stopB.stopId})`,
            changeType: 'Verified Exception',
          },
        ],
        affectedRelationships: [
          'Preserves both master stops, linked routes, and city mappings untouched.',
          'Automatically re-opens if either stop name or coordinates change later.',
        ],
        validationError:
          reasonText.trim().length < 5
            ? 'Explain why these two stops are physically distinct (at least 5 characters).'
            : null,
        isDirty: true,
      })
      return
    }

    if (nextAction === 'LEAVE_UNDER_REVIEW') {
      onChange({
        ...draft,
        mode: 'decision',
        decisionStatus: 'UNDER_REVIEW',
        actionType: 'LEAVE_UNDER_REVIEW',
        reason: reasonText,
        payload: { ...draft.payload, actionType: 'LEAVE_UNDER_REVIEW', reason: reasonText },
        changes: [
          {
            field: 'Duplicate Review State',
            before: detail.resolutionStatus,
            after: 'Under Review',
            changeType: 'Modified',
          },
        ],
        affectedRelationships: ['Flags this pair for field verification without editing catalog records.'],
        validationError: null,
        isDirty: true,
      })
      return
    }

    if (nextAction === 'EDIT_A' || nextAction === 'EDIT_B') {
      const target = nextAction === 'EDIT_A' ? stopA : stopB
      const nameVal = fields.stopName.trim() || target.stopName
      const locVal = fields.locality.trim() || target.locality
      const distVal = fields.district.trim() || target.district
      const latNum = fields.latitude.trim() ? Number(fields.latitude.trim()) : target.latitude
      const lngNum = fields.longitude.trim() ? Number(fields.longitude.trim()) : target.longitude
      const invalidCoords =
        latNum === null ||
        lngNum === null ||
        !Number.isFinite(latNum) ||
        !Number.isFinite(lngNum)

      onChange({
        ...draft,
        mode: 'resolve',
        actionType: 'UPDATE_STOP',
        reason: reasonText,
        payload: {
          actionType: 'UPDATE_STOP',
          expectedRevision: stopA.revision,
          secondaryRevision: stopB.revision,
          targetStopId: target.stopId,
          stopName: nameVal,
          locality: locVal,
          district: distVal,
          state: target.state || 'West Bengal',
          latitude: latNum,
          longitude: lngNum,
          reason: reasonText,
        },
        changes: [
          {
            field: `${target.stopId} · Stop Name`,
            before: target.stopName,
            after: nameVal,
            changeType: 'Modified',
          },
          {
            field: `${target.stopId} · Coordinates`,
            before: `${target.latitude ?? '—'}, ${target.longitude ?? '—'}`,
            after: `${latNum ?? '—'}, ${lngNum ?? '—'}`,
            changeType: 'Modified',
          },
        ],
        affectedRelationships: [`Updates only ${target.stopId} in public.bus_stops.`],
        validationError: invalidCoords ? 'Provide valid numeric latitude & longitude.' : null,
        isDirty: true,
      })
      return
    }

    // MERGE_STOPS (Owner only)
    const survivor = survSide === 'A' ? stopA : stopB
    const retired = survSide === 'A' ? stopB : stopA
    const chosenName = (mergePrefs.stopName === 'A' ? stopA : stopB).stopName
    const chosenLoc = (mergePrefs.locality === 'A' ? stopA : stopB).locality
    const chosenDist = (mergePrefs.district === 'A' ? stopA : stopB).district
    const chosenCoordsFrom = mergePrefs.coords === 'A' ? stopA : stopB
    onChange({
      ...draft,
      mode: 'resolve',
      actionType: 'MERGE_STOPS',
      reason: reasonText,
      payload: {
        actionType: 'MERGE_STOPS',
        expectedRevision: stopA.revision,
        secondaryRevision: stopB.revision,
        survivingStopId: survivor.stopId,
        retiredStopId: retired.stopId,
        stopName: chosenName,
        locality: chosenLoc,
        district: chosenDist,
        state: survivor.state || 'West Bengal',
        latitude: chosenCoordsFrom.latitude,
        longitude: chosenCoordsFrom.longitude,
        reason: reasonText,
      },
      changes: [
        {
          field: 'Surviving Canonical Stop',
          before: `${survivor.stopName} (${survivor.stopId})`,
          after: `${chosenName} (${survivor.stopId}) · ${chosenLoc || '—'}, ${chosenDist || '—'}`,
          changeType: 'Modified',
        },
        {
          field: 'Merged GPS Coordinates',
          before: `${survivor.latitude ?? '—'}, ${survivor.longitude ?? '—'}`,
          after: `${chosenCoordsFrom.latitude ?? '—'}, ${chosenCoordsFrom.longitude ?? '—'}`,
          changeType:
            chosenCoordsFrom.stopId === survivor.stopId ? 'Modified' : 'Added',
        },
        {
          field: 'Retired Duplicate Stop',
          before: `${retired.stopName} (${retired.stopId})`,
          after: 'Permanently merged & deleted in single DB transaction',
          changeType: 'Removed',
        },
      ],
      affectedRelationships: [
        `Reassigns ${retired.originRouteCount} origin refs, ${retired.destinationRouteCount} destination refs, ${retired.routeStopVisitCount} ordered route stops, and ${retired.cities.length} city mappings from ${retired.stopId} to ${survivor.stopId}.`,
        'Requires Owner privileges and rolls back atomically if any foreign key or revision check fails.',
      ],
      validationError: !isOwner
        ? 'Merging stops permanently deletes the retired stop and requires an Owner administrator account.'
        : null,
      isDirty: true,
    })
  }

  const compareFields: Array<{ label: string; a: string; b: string; diff: boolean }> = [
    {
      label: 'Stop Name',
      a: stopA.stopName,
      b: stopB.stopName,
      diff: stopA.stopName.trim().toLowerCase() !== stopB.stopName.trim().toLowerCase(),
    },
    { label: 'Stop ID', a: stopA.stopId, b: stopB.stopId, diff: true },
    {
      label: 'Locality',
      a: stopA.locality || '—',
      b: stopB.locality || '—',
      diff: (stopA.locality || '').toLowerCase() !== (stopB.locality || '').toLowerCase(),
    },
    {
      label: 'District',
      a: stopA.district || '—',
      b: stopB.district || '—',
      diff: (stopA.district || '').toLowerCase() !== (stopB.district || '').toLowerCase(),
    },
    {
      label: 'GPS Coordinates',
      a: `${stopA.latitude ?? '—'}, ${stopA.longitude ?? '—'}`,
      b: `${stopB.latitude ?? '—'}, ${stopB.longitude ?? '—'}`,
      diff: stopA.latitude !== stopB.latitude || stopA.longitude !== stopB.longitude,
    },
    {
      label: 'Linked Cities / Routes',
      a: `${stopA.cities.length} cities · ${stopA.routes.length} routes`,
      b: `${stopB.cities.length} cities · ${stopB.routes.length} routes`,
      diff: false,
    },
  ]

  return (
    <div className="space-y-5">
      {/* Distance & Reason Banner */}
      <div className="rounded-xl border border-[#FC7728]/30 bg-[#FFF8F2] p-3.5 flex flex-wrap items-center justify-between gap-2 text-[13px]">
        <span className="font-semibold text-[#A04100]">
          Flagged Reason: {detail.duplicateReason}
        </span>
        <span className="rounded-full bg-white px-3 py-0.5 font-mono text-[12px] font-bold text-[#0B2341] border border-[#E5E3DF]">
          Distance: {detail.distanceMeters != null && detail.distanceMeters >= 0 ? `${detail.distanceMeters.toFixed(1)} m` : 'N/A'}
        </span>
      </div>

      {/* Side-by-side Record A vs Record B Matrix */}
      <div className="overflow-hidden rounded-xl border border-[#E5E3DF] bg-white">
        <table className="w-full border-collapse text-left text-[13px]">
          <thead className="bg-[#F5F3EF] text-[11.5px] font-bold uppercase tracking-wider text-[#44474E] border-b border-[#E5E3DF]">
            <tr>
              <th className="px-4 py-2.5">Field</th>
              <th className="px-4 py-2.5">Record A ({stopA.stopId})</th>
              <th className="px-4 py-2.5">Record B ({stopB.stopId})</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EFECE7]">
            {compareFields.map((f) => (
              <tr key={f.label} className={f.diff ? 'bg-[#FFFBF7]' : ''}>
                <td className="px-4 py-2.5 font-semibold text-[#000D21] whitespace-nowrap">{f.label}</td>
                <td className="px-4 py-2.5 text-[#000D21] font-mono text-[12px]">{f.a}</td>
                <td className="px-4 py-2.5 text-[#000D21] font-mono text-[12px]">{f.b}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Action Picker */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
        {[
          { id: 'KEEP_BOTH_DISTINCT' as const, label: 'Keep Both — Distinct Stops', Icon: CheckCircle2 },
          { id: 'EDIT_A' as const, label: `Correct Record A`, Icon: Edit3 },
          { id: 'EDIT_B' as const, label: `Correct Record B`, Icon: Edit3 },
          { id: 'LEAVE_UNDER_REVIEW' as const, label: 'Leave Under Review', Icon: Clock },
          { id: 'MERGE_STOPS' as const, label: 'Merge Records (Owner)', Icon: GitMerge },
        ].map(({ id, label, Icon }) => {
          const active = action === id
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                if (id === 'EDIT_A' || id === 'EDIT_B') {
                  const target = id === 'EDIT_A' ? stopA : stopB
                  const seeded = {
                    stopName: target.stopName,
                    locality: target.locality,
                    district: target.district,
                    latitude: target.latitude != null ? String(target.latitude) : '',
                    longitude: target.longitude != null ? String(target.longitude) : '',
                  }
                  setEditFields(seeded)
                  selectAction(id, survivingSide, seeded, localReason)
                } else {
                  selectAction(id, survivingSide, editFields, localReason)
                }
              }}
              className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-[13px] font-bold transition-colors ${
                active
                  ? 'border-[#0B2341] bg-[#0B2341] text-white'
                  : 'border-[#E5E3DF] bg-white text-[#000D21] hover:border-[#0B2341]/40'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{label}</span>
            </button>
          )
        })}
      </div>

      {action === 'KEEP_BOTH_DISTINCT' && (
        <div className="space-y-1.5">
          <label className="block text-[13px] font-semibold text-[#000D21]">
            Distinct Stop Reason <span className="text-[#BA1A1A]">*</span>
          </label>
          <input
            type="text"
            value={localReason}
            onChange={(e) => {
              setLocalReason(e.target.value)
              selectAction('KEEP_BOTH_DISTINCT', survivingSide, editFields, e.target.value)
            }}
            placeholder="e.g. Opposite carriageways / separate terminal gates serving different routes"
            className="h-11 w-full rounded-xl border border-[#DEDCD7] bg-[#FBF9F5] px-3 text-[13.5px] focus:border-[#0B2341] focus:bg-white focus:outline-none"
          />
        </div>
      )}

      {(action === 'EDIT_A' || action === 'EDIT_B') && (
        <div className="rounded-xl border border-[#E5E3DF] bg-[#FBF9F5] p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[12px] font-semibold text-[#000D21] mb-1">Stop Name</label>
            <input
              type="text"
              value={editFields.stopName}
              onChange={(e) => {
                const next = { ...editFields, stopName: e.target.value }
                setEditFields(next)
                selectAction(action, survivingSide, next, localReason)
              }}
              className="h-10 w-full rounded-lg border border-[#DEDCD7] bg-white px-3 text-[13px]"
            />
          </div>
          <div>
            <label className="block text-[12px] font-semibold text-[#000D21] mb-1">Locality</label>
            <input
              type="text"
              value={editFields.locality}
              onChange={(e) => {
                const next = { ...editFields, locality: e.target.value }
                setEditFields(next)
                selectAction(action, survivingSide, next, localReason)
              }}
              className="h-10 w-full rounded-lg border border-[#DEDCD7] bg-white px-3 text-[13px]"
            />
          </div>
          <div>
            <label className="block text-[12px] font-semibold text-[#000D21] mb-1">Latitude</label>
            <input
              type="text"
              value={editFields.latitude}
              onChange={(e) => {
                const next = { ...editFields, latitude: e.target.value }
                setEditFields(next)
                selectAction(action, survivingSide, next, localReason)
              }}
              className="h-10 w-full rounded-lg border border-[#DEDCD7] bg-white px-3 font-mono text-[13px]"
            />
          </div>
          <div>
            <label className="block text-[12px] font-semibold text-[#000D21] mb-1">Longitude</label>
            <input
              type="text"
              value={editFields.longitude}
              onChange={(e) => {
                const next = { ...editFields, longitude: e.target.value }
                setEditFields(next)
                selectAction(action, survivingSide, next, localReason)
              }}
              className="h-10 w-full rounded-lg border border-[#DEDCD7] bg-white px-3 font-mono text-[13px]"
            />
          </div>
        </div>
      )}

      {action === 'MERGE_STOPS' && (
        <div className="rounded-xl border border-[#BA1A1A]/25 bg-[#FFF8F6] p-4 space-y-3">
          {!isOwner ? (
            <div className="flex items-start gap-2 text-[13px] font-semibold text-[#BA1A1A]">
              <ShieldAlert className="h-4 w-4 mt-0.5 shrink-0" />
              <span>Owner role required: standard editors can inspect, edit, or mark distinct, but only an Owner can permanently merge stops.</span>
            </div>
          ) : (
            <>
              <div className="text-[13px] font-bold text-[#000D21]">
                Select Surviving Canonical Stop
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {(['A', 'B'] as const).map((side) => {
                  const s = side === 'A' ? stopA : stopB
                  return (
                    <button
                      key={side}
                      type="button"
                      onClick={() => {
                        setSurvivingSide(side)
                        const synced = { stopName: side, locality: side, district: side, coords: side }
                        setMergeFieldSource(synced)
                        selectAction('MERGE_STOPS', side, editFields, localReason, synced)
                      }}
                      className={`rounded-lg border p-3 text-left ${
                        survivingSide === side
                          ? 'border-[#00522C] bg-[#00522C]/8 ring-2 ring-[#00522C]/15'
                          : 'border-[#DEDCD7] bg-white'
                      }`}
                    >
                      <div className="text-[13px] font-bold text-[#000D21]">
                        Keep {s.stopName} ({side})
                      </div>
                      <div className="font-mono text-[11.5px] text-[#44474E]">{s.stopId}</div>
                    </button>
                  )
                })}
              </div>

              <div className="pt-2 space-y-2">
                <div className="text-[12px] font-bold uppercase tracking-wider text-[#44474E]">
                  Resolve Conflicting Attribute Values
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[12.5px]">
                  {(
                    [
                      { key: 'stopName', label: 'Stop Name', valA: stopA.stopName, valB: stopB.stopName },
                      { key: 'locality', label: 'Locality', valA: stopA.locality || '—', valB: stopB.locality || '—' },
                      { key: 'district', label: 'District', valA: stopA.district || '—', valB: stopB.district || '—' },
                      {
                        key: 'coords',
                        label: 'GPS Coordinates',
                        valA: `${stopA.latitude ?? '—'}, ${stopA.longitude ?? '—'}`,
                        valB: `${stopB.latitude ?? '—'}, ${stopB.longitude ?? '—'}`,
                      },
                    ] as const
                  ).map((row) => (
                    <div key={row.key} className="rounded-lg border border-[#E5E3DF] bg-white p-2.5 space-y-1.5">
                      <div className="font-semibold text-[#000D21]">{row.label}</div>
                      <div className="flex flex-col gap-1">
                        {(['A', 'B'] as const).map((side) => (
                          <label key={side} className="inline-flex items-center gap-2 text-[12px] text-[#44474E]">
                            <input
                              type="radio"
                              name={`merge-${row.key}`}
                              checked={mergeFieldSource[row.key] === side}
                              onChange={() => {
                                const next = { ...mergeFieldSource, [row.key]: side }
                                setMergeFieldSource(next)
                                selectAction('MERGE_STOPS', survivingSide, editFields, localReason, next)
                              }}
                            />
                            <span className="truncate">
                              <strong>{side}:</strong> {side === 'A' ? row.valA : row.valB}
                            </span>
                          </label>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}
