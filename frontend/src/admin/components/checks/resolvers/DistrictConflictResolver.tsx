import { useMemo, useState } from 'react'
import { AlertTriangle, ArrowRightLeft, CheckCircle2, Clock, Unlink } from 'lucide-react'
import type { ResolverEditorProps } from '../resolutionTypes'

type ConflictAction =
  | 'KEEP_VERIFIED_EXCEPTION'
  | 'CHANGE_LINKED_CITY'
  | 'UNLINK_CITY_MAPPING'
  | 'LEAVE_UNDER_REVIEW'

export function DistrictConflictResolver({ detail, draft, onChange }: ResolverEditorProps) {
  const stop = (detail.primaryRecord.stop ?? {}) as Record<string, unknown>
  const city = (detail.primaryRecord.city ?? {}) as Record<string, unknown>
  const routes = detail.relationships.routes ?? []
  const availableCities = useMemo(
    () => detail.relationships.availableCities ?? [],
    [detail.relationships.availableCities],
  )

  const initialAction: ConflictAction =
    (draft.actionType as ConflictAction) &&
    ['KEEP_VERIFIED_EXCEPTION', 'CHANGE_LINKED_CITY', 'UNLINK_CITY_MAPPING', 'LEAVE_UNDER_REVIEW'].includes(
      draft.actionType,
    )
      ? (draft.actionType as ConflictAction)
      : 'KEEP_VERIFIED_EXCEPTION'

  const [selectedAction, setSelectedAction] = useState<ConflictAction>(initialAction)
  const [newCityId, setNewCityId] = useState(draft.payload.newCityId ?? '')
  const [localReason, setLocalReason] = useState(draft.reason)

  const syncDraft = (action: ConflictAction, targetCityId: string, reasonText: string) => {
    const cityObj = availableCities.find((c) => String(c.city_id) === targetCityId)
    const oldCityLabel = `${String(city.city_name ?? '')} (${String(city.city_id ?? '')})`

    if (action === 'KEEP_VERIFIED_EXCEPTION') {
      onChange({
        ...draft,
        mode: 'decision',
        decisionStatus: 'VERIFIED_EXCEPTION',
        actionType: 'KEEP_VERIFIED_EXCEPTION',
        reason: reasonText,
        payload: { ...draft.payload, actionType: 'KEEP_VERIFIED_EXCEPTION', reason: reasonText },
        changes: [
          {
            field: 'Mapping Exception Decision',
            before: 'Unresolved Cross-District Flag',
            after: `Verified Exception · ${oldCityLabel}`,
            changeType: 'Verified Exception',
          },
        ],
        affectedRelationships: [
          'Retains this (stop_id, city_id) relationship cleanly in public.bus_stop_cities.',
          'Automatically re-opens if stop district or city district changes later.',
        ],
        validationError:
          reasonText.trim().length < 5
            ? 'Provide an administrator verification reason (at least 5 characters) explaining why this cross-district hub link is valid.'
            : null,
        isDirty: true,
      })
      return
    }

    if (action === 'CHANGE_LINKED_CITY') {
      onChange({
        ...draft,
        mode: 'resolve',
        actionType: 'CHANGE_LINKED_CITY',
        reason: reasonText,
        payload: {
          ...draft.payload,
          actionType: 'CHANGE_LINKED_CITY',
          expectedRevision: detail.revision,
          newCityId: targetCityId,
          reason: reasonText,
        },
        changes: [
          {
            field: 'Linked Canonical City',
            before: oldCityLabel,
            after: cityObj ? `${String(cityObj.city_name)} (${targetCityId})` : 'Select replacement city',
            changeType: 'Modified',
          },
        ],
        affectedRelationships: [
          'Replaces only this stop-city row in public.bus_stop_cities.',
          'Master stop, old city, new city, and route itineraries remain untouched.',
        ],
        validationError: !targetCityId ? 'Select the corrected canonical city.' : null,
        isDirty: true,
      })
      return
    }

    if (action === 'UNLINK_CITY_MAPPING') {
      onChange({
        ...draft,
        mode: 'resolve',
        actionType: 'UNLINK_CITY_MAPPING',
        reason: reasonText,
        payload: {
          ...draft.payload,
          actionType: 'UNLINK_CITY_MAPPING',
          expectedRevision: detail.revision,
          reason: reasonText,
        },
        changes: [
          {
            field: 'Stop-to-City Association',
            before: `${String(stop.stop_name ?? '')} ↔ ${oldCityLabel}`,
            after: 'Unlinked from public.bus_stop_cities',
            changeType: 'Removed',
          },
        ],
        affectedRelationships: [
          'Deletes only this single association row in public.bus_stop_cities.',
          'Does NOT delete the master bus stop, city, or any dependent bus routes.',
        ],
        validationError: null,
        isDirty: true,
      })
      return
    }

    onChange({
      ...draft,
      mode: 'decision',
      decisionStatus: 'UNDER_REVIEW',
      actionType: 'LEAVE_UNDER_REVIEW',
      reason: reasonText,
      payload: { ...draft.payload, actionType: 'LEAVE_UNDER_REVIEW', reason: reasonText },
      changes: [
        {
          field: 'Review Status',
          before: detail.resolutionStatus,
          after: 'Under Review (Open for follow-up)',
          changeType: 'Modified',
        },
      ],
      affectedRelationships: ['Marks this finding Under Review in admin telemetry without mutating catalog data.'],
      validationError: null,
      isDirty: true,
    })
  }

  return (
    <div className="space-y-5">
      {/* Side-by-side Geographical Evidence Comparison */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-xl border border-[#E5E3DF] bg-[#FBF9F5] p-4 space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#0B2341]">
            Left · Bus Stop Evidence
          </div>
          <div className="text-[15px] font-bold text-[#000D21]">{String(stop.stop_name ?? '—')}</div>
          <dl className="grid grid-cols-2 gap-2 text-[12.5px]">
            <div>
              <dt className="text-[#44474E]">Stop ID</dt>
              <dd className="font-mono font-semibold text-[#000D21]">{String(stop.stop_id ?? '—')}</dd>
            </div>
            <div>
              <dt className="text-[#44474E]">Locality</dt>
              <dd className="font-semibold text-[#000D21]">{String(stop.locality ?? '—')}</dd>
            </div>
            <div>
              <dt className="text-[#44474E]">Stop District</dt>
              <dd className="font-bold text-[#A04100]">{String(stop.district ?? '—')}</dd>
            </div>
            <div>
              <dt className="text-[#44474E]">Coordinates</dt>
              <dd className="font-mono text-[#000D21]">
                {String(stop.latitude ?? '—')}, {String(stop.longitude ?? '—')}
              </dd>
            </div>
          </dl>
          <div className="pt-1 text-[12px] text-[#44474E]">
            Used by <strong>{routes.length}</strong> catalog routes.
          </div>
        </div>

        <div className="rounded-xl border border-[#E5E3DF] bg-[#FBF9F5] p-4 space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#0B2341]">
            Right · Linked Canonical City
          </div>
          <div className="text-[15px] font-bold text-[#000D21]">{String(city.city_name ?? '—')}</div>
          <dl className="grid grid-cols-2 gap-2 text-[12.5px]">
            <div>
              <dt className="text-[#44474E]">City ID</dt>
              <dd className="font-mono font-semibold text-[#000D21]">{String(city.city_id ?? '—')}</dd>
            </div>
            <div>
              <dt className="text-[#44474E]">State</dt>
              <dd className="font-semibold text-[#000D21]">{String(city.state ?? 'West Bengal')}</dd>
            </div>
            <div>
              <dt className="text-[#44474E]">City District</dt>
              <dd className="font-bold text-[#0B2341]">{String(city.district ?? '—')}</dd>
            </div>
          </dl>
          <div className="pt-1 flex items-start gap-1.5 text-[12px] text-[#92400E]">
            <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
            <span>Greater Kolkata suburban corridors may legitimately cross into North/South 24 Parganas or Howrah.</span>
          </div>
        </div>
      </div>

      {/* Resolution Options */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {(
          [
            {
              id: 'KEEP_VERIFIED_EXCEPTION',
              title: 'Keep as Verified Exception',
              desc: 'Approve legitimate metropolitan hub relationship with audit justification.',
              Icon: CheckCircle2,
            },
            {
              id: 'CHANGE_LINKED_CITY',
              title: 'Change Linked City',
              desc: 'Replace erroneous city association with the geographically accurate city.',
              Icon: ArrowRightLeft,
            },
            {
              id: 'UNLINK_CITY_MAPPING',
              title: 'Unlink Incorrect Mapping',
              desc: 'Remove only this mapping row while preserving stop & route records.',
              Icon: Unlink,
            },
            {
              id: 'LEAVE_UNDER_REVIEW',
              title: 'Leave Under Review',
              desc: 'Record investigation notes without altering live database links yet.',
              Icon: Clock,
            },
          ] as const
        ).map((opt) => {
          const active = selectedAction === opt.id
          const Icon = opt.Icon
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                setSelectedAction(opt.id)
                syncDraft(opt.id, newCityId, localReason)
              }}
              className={`rounded-xl border p-3.5 text-left transition-colors ${
                active
                  ? 'border-[#0B2341] bg-[#0B2341]/5 ring-2 ring-[#0B2341]/12'
                  : 'border-[#E5E3DF] bg-white hover:border-[#0B2341]/35'
              }`}
            >
              <div className="flex items-center gap-2 text-[13.5px] font-bold text-[#000D21]">
                <Icon className="h-4 w-4 text-[#0B2341]" />
                {opt.title}
              </div>
              <p className="mt-1 text-[12px] text-[#44474E]">{opt.desc}</p>
            </button>
          )
        })}
      </div>

      {selectedAction === 'CHANGE_LINKED_CITY' && (
        <div className="space-y-1.5">
          <label className="block text-[13px] font-semibold text-[#000D21]">
            Replacement Canonical City
          </label>
          <select
            value={newCityId}
            onChange={(e) => {
              setNewCityId(e.target.value)
              syncDraft('CHANGE_LINKED_CITY', e.target.value, localReason)
            }}
            className="h-11 w-full rounded-xl border border-[#DEDCD7] bg-white px-3 text-[13.5px] text-[#000D21] focus:border-[#0B2341] focus:outline-none"
          >
            <option value="">Select replacement city...</option>
            {availableCities
              .filter((c) => String(c.city_id) !== String(city.city_id))
              .map((c) => (
                <option key={String(c.city_id)} value={String(c.city_id)}>
                  {String(c.city_name)} — {String(c.district)} ({String(c.city_id)})
                </option>
              ))}
          </select>
        </div>
      )}

      {selectedAction === 'KEEP_VERIFIED_EXCEPTION' && (
        <div className="space-y-1.5">
          <label className="block text-[13px] font-semibold text-[#000D21]">
            Verification Justification <span className="text-[#BA1A1A]">*</span>
          </label>
          <input
            type="text"
            value={localReason}
            onChange={(e) => {
              setLocalReason(e.target.value)
              syncDraft('KEEP_VERIFIED_EXCEPTION', newCityId, e.target.value)
            }}
            placeholder="e.g. Greater Kolkata Metropolitan transit hub serving Barasat corridor"
            className="h-11 w-full rounded-xl border border-[#DEDCD7] bg-[#FBF9F5] px-3 text-[13.5px] focus:border-[#0B2341] focus:bg-white focus:outline-none"
          />
        </div>
      )}
    </div>
  )
}
