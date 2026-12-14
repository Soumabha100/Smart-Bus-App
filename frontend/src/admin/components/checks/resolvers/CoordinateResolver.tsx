import { Suspense, lazy, useState } from 'react'
import { AlertCircle } from 'lucide-react'
import type { ResolverEditorProps } from '../resolutionTypes'

const LazyStopLocationPreview = lazy(() => import('../../StopLocationPreview'))

export function CoordinateResolver({ detail, draft, onChange }: ResolverEditorProps) {
  const stop = detail.primaryRecord
  const initialLat =
    draft.payload.latitude != null
      ? String(draft.payload.latitude)
      : stop.latitude != null
        ? String(stop.latitude)
        : ''
  const initialLng =
    draft.payload.longitude != null
      ? String(draft.payload.longitude)
      : stop.longitude != null
        ? String(stop.longitude)
        : ''

  const [latStr, setLatStr] = useState(initialLat)
  const [lngStr, setLngStr] = useState(initialLng)

  const handleUpdate = (nextLat: string, nextLng: string) => {
    setLatStr(nextLat)
    setLngStr(nextLng)

    const latTrim = nextLat.trim()
    const lngTrim = nextLng.trim()
    const latNum = latTrim ? Number(latTrim) : null
    const lngNum = lngTrim ? Number(lngTrim) : null

    let validationError: string | null = null
    if (latNum === null || lngNum === null || !Number.isFinite(latNum) || !Number.isFinite(lngNum)) {
      validationError = 'Enter both valid numeric latitude and longitude.'
    } else if (Math.abs(latNum - 22.5726) < 0.0001 && Math.abs(lngNum - 88.3639) < 0.0001) {
      validationError = 'Un-geocoded Kolkata placeholder centroid (22.5726, 88.3639) is rejected.'
    } else if (latNum < 21.2 || latNum > 27.6 || lngNum < 85.5 || lngNum > 90.0) {
      validationError = 'Coordinates fall outside West Bengal service bounds (21.2–27.6 N, 85.5–90.0 E).'
    }

    onChange({
      ...draft,
      mode: 'resolve',
      actionType: 'UPDATE_STOP_COORDINATES',
      payload: {
        ...draft.payload,
        actionType: 'UPDATE_STOP_COORDINATES',
        expectedRevision: detail.revision,
        latitude: latNum,
        longitude: lngNum,
      },
      changes: [
        {
          field: 'Latitude',
          before: stop.latitude === 0 ? '0' : String(stop.latitude ?? 'Missing (NULL)'),
          after: latTrim || '—',
          changeType: 'Modified',
        },
        {
          field: 'Longitude',
          before: stop.longitude === 0 ? '0' : String(stop.longitude ?? 'Missing (NULL)'),
          after: lngTrim || '—',
          changeType: 'Modified',
        },
      ],
      affectedRelationships: [
        'Preserves exact decimal precision on public.bus_stops and removes false centroid duplicate pairs.',
      ],
      validationError,
      isDirty: true,
    })
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-[#E5E3DF] bg-[#FBF9F5] p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 text-[13px]">
        <div>
          <span className="block text-[11px] font-bold uppercase tracking-wider text-[#44474E]">Stop Name</span>
          <span className="font-bold text-[#000D21]">{String(stop.stop_name ?? '—')}</span>
        </div>
        <div>
          <span className="block text-[11px] font-bold uppercase tracking-wider text-[#44474E]">Locality</span>
          <span className="font-medium text-[#000D21]">{String(stop.locality ?? '—')}</span>
        </div>
        <div>
          <span className="block text-[11px] font-bold uppercase tracking-wider text-[#44474E]">District</span>
          <span className="font-medium text-[#000D21]">{String(stop.district ?? '—')}</span>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <label htmlFor="coord-lat" className="block text-[13px] font-semibold text-[#000D21]">
            Proposed Latitude (West Bengal: 21.20 – 27.60 N)
          </label>
          <input
            id="coord-lat"
            type="text"
            inputMode="decimal"
            value={latStr}
            onChange={(e) => handleUpdate(e.target.value, lngStr)}
            placeholder="e.g. 22.515000"
            className="h-11 w-full rounded-xl border border-[#DEDCD7] bg-white px-3.5 font-mono text-[13.5px] text-[#000D21] focus:border-[#0B2341] focus:outline-none focus:ring-2 focus:ring-[#0B2341]/12"
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="coord-lng" className="block text-[13px] font-semibold text-[#000D21]">
            Proposed Longitude (West Bengal: 85.50 – 90.00 E)
          </label>
          <input
            id="coord-lng"
            type="text"
            inputMode="decimal"
            value={lngStr}
            onChange={(e) => handleUpdate(latStr, e.target.value)}
            placeholder="e.g. 88.412000"
            className="h-11 w-full rounded-xl border border-[#DEDCD7] bg-white px-3.5 font-mono text-[13.5px] text-[#000D21] focus:border-[#0B2341] focus:outline-none focus:ring-2 focus:ring-[#0B2341]/12"
          />
        </div>
      </div>

      {draft.validationError && (
        <div className="flex items-start gap-2 rounded-xl border border-[#BA1A1A]/25 bg-[#FFF8F6] px-3.5 py-2.5 text-[12.5px] font-medium text-[#BA1A1A]">
          <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
          <span>{draft.validationError}</span>
        </div>
      )}

      <Suspense
        fallback={<div className="h-36 w-full rounded-xl bg-[#F5F3EF] animate-pulse" />}
      >
        <LazyStopLocationPreview
          stopName={String(stop.stop_name ?? 'Stop Preview')}
          latitude={latStr}
          longitude={lngStr}
        />
      </Suspense>
    </div>
  )
}
