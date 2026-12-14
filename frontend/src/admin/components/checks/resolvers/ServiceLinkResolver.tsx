import { useMemo, useState } from 'react'
import { Info } from 'lucide-react'
import { CustomFieldsSection } from '../../CustomFieldsSection'
import type { ResolverEditorProps } from '../resolutionTypes'

export function ServiceLinkResolver({ detail, draft, onChange }: ResolverEditorProps) {
  const operators = useMemo(() => detail.relationships.operators ?? [], [detail.relationships.operators])
  const calendars = useMemo(() => detail.relationships.calendars ?? [], [detail.relationships.calendars])
  const stops = detail.relationships.orderedStops ?? []

  const [form, setForm] = useState({
    operatorId: draft.payload.operatorId ?? '',
    publishedBusName: draft.payload.publishedBusName ?? '',
    coachType: draft.payload.coachType ?? '',
    seatType: draft.payload.seatType ?? '',
    isAc: draft.payload.isAc ?? false,
    calendarId: draft.payload.calendarId ?? '',
    firstDeparture: draft.payload.firstDeparture ?? '',
    lastDeparture: draft.payload.lastDeparture ?? '',
    frequencyMinMinutes: draft.payload.frequencyMinMinutes ? String(draft.payload.frequencyMinMinutes) : '',
    typicalDurationMinutes: draft.payload.typicalDurationMinutes
      ? String(draft.payload.typicalDurationMinutes)
      : '',
    minFareInr: draft.payload.minFareInr ? String(draft.payload.minFareInr) : '',
    sourceId: draft.payload.sourceId ?? String(detail.primaryRecord.source_id ?? ''),
    customFields: draft.payload.customFields ?? {},
  })

  const sync = (next: typeof form) => {
    setForm(next)
    const freq = Number(next.frequencyMinMinutes)
    const dur = Number(next.typicalDurationMinutes)
    const fare = Number(next.minFareInr)

    let validationError: string | null = null
    if (!next.operatorId) validationError = 'Select a verified operator.'
    else if (!next.publishedBusName.trim()) validationError = 'Enter published bus name.'
    else if (!next.coachType.trim() || !next.seatType.trim()) validationError = 'Enter coach type and seat layout.'
    else if (!next.calendarId) validationError = 'Select an operating service calendar.'
    else if (!next.firstDeparture.trim() || !next.lastDeparture.trim())
      validationError = 'Enter valid HH:mm first and last departure times.'
    else if (!Number.isFinite(freq) || freq < 1 || !Number.isFinite(dur) || dur < 1 || !Number.isFinite(fare) || fare < 1)
      validationError = 'Frequency, typical duration, and minimum fare must be positive numbers.'

    onChange({
      ...draft,
      mode: 'resolve',
      actionType: 'CREATE_LINKED_SERVICE',
      payload: {
        ...draft.payload,
        actionType: 'CREATE_LINKED_SERVICE',
        expectedRevision: detail.revision,
        operatorId: next.operatorId,
        publishedBusName: next.publishedBusName.trim(),
        coachType: next.coachType.trim(),
        seatType: next.seatType.trim(),
        isAc: next.isAc,
        calendarId: next.calendarId,
        firstDeparture: next.firstDeparture.trim(),
        lastDeparture: next.lastDeparture.trim(),
        frequencyMinMinutes: Number.isFinite(freq) ? freq : undefined,
        typicalDurationMinutes: Number.isFinite(dur) ? dur : undefined,
        minFareInr: Number.isFinite(fare) ? fare : undefined,
        sourceId: next.sourceId.trim() || undefined,
        customFields: next.customFields,
      },
      changes: [
        {
          field: 'Linked Bus Service',
          before: 'None (Directory-only route)',
          after: `${next.publishedBusName || '—'} · ₹${next.minFareInr || '—'} (${next.coachType || '—'})`,
          changeType: 'Added',
        },
        {
          field: 'Operating Schedule',
          before: '—',
          after: `${next.firstDeparture || '—'} – ${next.lastDeparture || '—'} every ${next.frequencyMinMinutes || '—'}m`,
          changeType: 'Added',
        },
      ],
      affectedRelationships: [
        `Inserts commercial service linked strictly to route ${detail.recordId} inside public.bus_services.`,
        'Revalidates directory coverage immediately after commit.',
      ],
      validationError,
      isDirty: true,
    })
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-[#0B2341]/15 bg-[#FBF9F5] p-3.5 flex items-start gap-2.5 text-[12.5px] text-[#44474E]">
        <Info className="h-4 w-4 text-[#0B2341] mt-0.5 shrink-0" />
        <div>
          Corridor:{' '}
          <strong className="text-[#000D21]">
            {String(detail.primaryRecord.origin_stop_name ?? detail.primaryRecord.origin_stop_id)} →{' '}
            {String(detail.primaryRecord.destination_stop_name ?? detail.primaryRecord.destination_stop_id)}
          </strong>{' '}
          ({stops.length} ordered stops). Never fabricate commercial fares—enter only verified operator &amp; schedule metadata.
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <div>
          <label className="block text-[12.5px] font-semibold text-[#000D21] mb-1">Operator *</label>
          <select
            value={form.operatorId}
            onChange={(e) => sync({ ...form, operatorId: e.target.value })}
            className="h-10 w-full rounded-lg border border-[#DEDCD7] bg-white px-3 text-[13px]"
          >
            <option value="">Select operator...</option>
            {operators.map((op) => (
              <option key={String(op.operator_id)} value={String(op.operator_id)}>
                {String(op.operator_name)} ({String(op.service_type)})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[12.5px] font-semibold text-[#000D21] mb-1">Published Bus Name *</label>
          <input
            type="text"
            value={form.publishedBusName}
            onChange={(e) => sync({ ...form, publishedBusName: e.target.value })}
            placeholder="e.g. WBTC S12 Express"
            className="h-10 w-full rounded-lg border border-[#DEDCD7] bg-white px-3 text-[13px]"
          />
        </div>

        <div>
          <label className="block text-[12.5px] font-semibold text-[#000D21] mb-1">Coach Type *</label>
          <input
            type="text"
            value={form.coachType}
            onChange={(e) => sync({ ...form, coachType: e.target.value })}
            placeholder="e.g. Volvo AC / Ordinary"
            className="h-10 w-full rounded-lg border border-[#DEDCD7] bg-white px-3 text-[13px]"
          />
        </div>

        <div>
          <label className="block text-[12.5px] font-semibold text-[#000D21] mb-1">Seat Layout *</label>
          <input
            type="text"
            value={form.seatType}
            onChange={(e) => sync({ ...form, seatType: e.target.value })}
            placeholder="e.g. 2x2 Seater"
            className="h-10 w-full rounded-lg border border-[#DEDCD7] bg-white px-3 text-[13px]"
          />
        </div>

        <div>
          <label className="block text-[12.5px] font-semibold text-[#000D21] mb-1">Service Calendar *</label>
          <select
            value={form.calendarId}
            onChange={(e) => sync({ ...form, calendarId: e.target.value })}
            className="h-10 w-full rounded-lg border border-[#DEDCD7] bg-white px-3 text-[13px]"
          >
            <option value="">Select calendar...</option>
            {calendars.map((c) => (
              <option key={String(c.calendar_id)} value={String(c.calendar_id)}>
                {String(c.calendar_name)} ({String(c.active_days_summary)})
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-end pb-2">
          <label className="inline-flex items-center gap-2 text-[13px] font-semibold text-[#000D21]">
            <input
              type="checkbox"
              checked={form.isAc}
              onChange={(e) => sync({ ...form, isAc: e.target.checked })}
              className="h-4 w-4 rounded border-[#DEDCD7]"
            />
            Air-Conditioned Service (is_ac)
          </label>
        </div>

        <div>
          <label className="block text-[12.5px] font-semibold text-[#000D21] mb-1">First Departure (HH:mm) *</label>
          <input
            type="text"
            value={form.firstDeparture}
            onChange={(e) => sync({ ...form, firstDeparture: e.target.value })}
            placeholder="06:00"
            className="h-10 w-full rounded-lg border border-[#DEDCD7] bg-white px-3 font-mono text-[13px]"
          />
        </div>

        <div>
          <label className="block text-[12.5px] font-semibold text-[#000D21] mb-1">Last Departure (HH:mm) *</label>
          <input
            type="text"
            value={form.lastDeparture}
            onChange={(e) => sync({ ...form, lastDeparture: e.target.value })}
            placeholder="21:30"
            className="h-10 w-full rounded-lg border border-[#DEDCD7] bg-white px-3 font-mono text-[13px]"
          />
        </div>

        <div>
          <label className="block text-[12.5px] font-semibold text-[#000D21] mb-1">Frequency (Minutes) *</label>
          <input
            type="number"
            min={1}
            value={form.frequencyMinMinutes}
            onChange={(e) => sync({ ...form, frequencyMinMinutes: e.target.value })}
            className="h-10 w-full rounded-lg border border-[#DEDCD7] bg-white px-3 text-[13px]"
          />
        </div>

        <div>
          <label className="block text-[12.5px] font-semibold text-[#000D21] mb-1">Typical Duration (Minutes) *</label>
          <input
            type="number"
            min={1}
            value={form.typicalDurationMinutes}
            onChange={(e) => sync({ ...form, typicalDurationMinutes: e.target.value })}
            className="h-10 w-full rounded-lg border border-[#DEDCD7] bg-white px-3 text-[13px]"
          />
        </div>

        <div>
          <label className="block text-[12.5px] font-semibold text-[#000D21] mb-1">Minimum Fare (INR ₹) *</label>
          <input
            type="number"
            min={1}
            value={form.minFareInr}
            onChange={(e) => sync({ ...form, minFareInr: e.target.value })}
            className="h-10 w-full rounded-lg border border-[#DEDCD7] bg-white px-3 text-[13px]"
          />
        </div>
      </div>

      <CustomFieldsSection
        resourceType="bus_services"
        values={form.customFields}
        onChange={(nextCustom) => sync({ ...form, customFields: nextCustom })}
      />
    </div>
  )
}
