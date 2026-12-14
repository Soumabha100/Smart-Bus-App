import { useMemo, useState } from 'react'
import { AlertTriangle, Check, Link2, MapPin, Search } from 'lucide-react'
import type { ResolverEditorProps } from '../resolutionTypes'

export function CityMappingResolver({ detail, draft, onChange }: ResolverEditorProps) {
  const [cityQuery, setCityQuery] = useState('')
  const [selectedCityId, setSelectedCityId] = useState(draft.payload.cityId ?? '')

  const stop = detail.primaryRecord
  const stopDistrict = String(stop.district ?? '').trim().toLowerCase()
  const existingCities = detail.relationships.cities ?? []
  const existingIds = new Set(existingCities.map((c) => String(c.city_id)))
  const availableCities = useMemo(
    () => detail.relationships.availableCities ?? [],
    [detail.relationships.availableCities],
  )

  const filteredCities = useMemo(() => {
    const q = cityQuery.trim().toLowerCase()
    if (!q) return availableCities
    return availableCities.filter(
      (c) =>
        String(c.city_name ?? '').toLowerCase().includes(q) ||
        String(c.city_id ?? '').toLowerCase().includes(q) ||
        String(c.district ?? '').toLowerCase().includes(q),
    )
  }, [availableCities, cityQuery])

  const selectCity = (city: Record<string, unknown>) => {
    const cityId = String(city.city_id)
    if (existingIds.has(cityId)) return
    setSelectedCityId(cityId)
    const cityDistrict = String(city.district ?? '').trim().toLowerCase()
    const districtDiff = stopDistrict && cityDistrict && stopDistrict !== cityDistrict

    onChange({
      ...draft,
      mode: 'resolve',
      actionType: 'LINK_STOP_CITY',
      payload: {
        ...draft.payload,
        actionType: 'LINK_STOP_CITY',
        expectedRevision: detail.revision,
        cityId,
      },
      changes: [
        {
          field: 'Canonical City Mapping',
          before: existingCities.length === 0 ? 'Unmapped (0 linked cities)' : `${existingCities.length} existing`,
          after: `${String(city.city_name)} (${cityId})`,
          changeType: 'Added',
        },
        ...(districtDiff
          ? [
              {
                field: 'Cross-District Check Notice',
                before: `Stop District: ${String(stop.district ?? '—')}`,
                after: `City District: ${String(city.district ?? '—')}`,
                changeType: 'Modified' as const,
              },
            ]
          : []),
      ],
      affectedRelationships: [
        'Inserts one canonical (stop_id, city_id) row into public.bus_stop_cities.',
        'Prevented against duplicates by composite primary/unique key checks.',
      ],
      validationError: null,
      isDirty: true,
    })
  }

  return (
    <div className="space-y-4">
      {/* Geographical Verification Context */}
      <div className="rounded-xl border border-[#E5E3DF] bg-[#FBF9F5] p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 text-[13px]">
        <div>
          <span className="block text-[11px] font-bold uppercase tracking-wider text-[#44474E]">Stop Name</span>
          <span className="font-bold text-[#000D21]">{String(stop.stop_name ?? '—')}</span>
        </div>
        <div>
          <span className="block text-[11px] font-bold uppercase tracking-wider text-[#44474E]">Locality</span>
          <span className="font-medium text-[#000D21]">{String(stop.locality ?? '—')}</span>
        </div>
        <div>
          <span className="block text-[11px] font-bold uppercase tracking-wider text-[#44474E]">District &amp; State</span>
          <span className="font-medium text-[#000D21]">
            {String(stop.district ?? '—')}, {String(stop.state ?? 'West Bengal')}
          </span>
        </div>
        <div>
          <span className="block text-[11px] font-bold uppercase tracking-wider text-[#44474E]">Coordinates</span>
          <span className="inline-flex items-center gap-1 font-mono text-[12px] text-[#0B2341]">
            <MapPin className="h-3.5 w-3.5" />
            {stop.latitude != null ? String(stop.latitude) : '—'}, {stop.longitude != null ? String(stop.longitude) : '—'}
          </span>
        </div>
      </div>

      {/* City Selector */}
      <div className="space-y-2.5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#44474E]" />
          <input
            type="search"
            value={cityQuery}
            onChange={(e) => setCityQuery(e.target.value)}
            placeholder="Search canonical cities by name, ID, or district..."
            className="h-10 w-full rounded-lg border border-[#DEDCD7] bg-white pl-9 pr-3 text-[13px] focus:border-[#0B2341] focus:outline-none"
          />
        </div>

        <div className="max-h-[290px] overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2.5 pr-1">
          {filteredCities.map((city) => {
            const cid = String(city.city_id)
            const alreadyLinked = existingIds.has(cid)
            const isSelected = selectedCityId === cid
            const mismatch =
              stopDistrict && String(city.district ?? '').trim().toLowerCase() !== stopDistrict

            return (
              <button
                key={cid}
                type="button"
                disabled={alreadyLinked}
                onClick={() => selectCity(city)}
                className={`flex items-center justify-between gap-2 rounded-xl border p-3 text-left transition-colors ${
                  alreadyLinked
                    ? 'border-[#00522C]/25 bg-[#00522C]/5 opacity-75 cursor-not-allowed'
                    : isSelected
                      ? 'border-[#0B2341] bg-[#0B2341]/6 ring-2 ring-[#0B2341]/15'
                      : 'border-[#E5E3DF] bg-white hover:border-[#0B2341]/40'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[13.5px] font-bold text-[#000D21] truncate">
                      {String(city.city_name)}
                    </span>
                    {mismatch && !alreadyLinked && (
                      <span
                        title={`District differs from stop (${String(stop.district ?? '')})`}
                        className="inline-flex items-center gap-0.5 rounded bg-[#FC7728]/15 px-1.5 py-0.5 text-[10.5px] font-bold text-[#A04100]"
                      >
                        <AlertTriangle className="h-3 w-3" />
                        Cross-District
                      </span>
                    )}
                  </div>
                  <div className="text-[12px] text-[#44474E] truncate">
                    {String(city.district)} · <span className="font-mono text-[11px]">{cid}</span>
                  </div>
                </div>
                <span className="shrink-0">
                  {alreadyLinked ? (
                    <span className="inline-flex items-center gap-1 text-[11.5px] font-bold text-[#00522C]">
                      <Check className="h-3.5 w-3.5" /> Linked
                    </span>
                  ) : isSelected ? (
                    <span className="inline-flex items-center gap-1 rounded-lg bg-[#0B2341] px-2.5 py-1 text-[11.5px] font-semibold text-white">
                      <Check className="h-3.5 w-3.5" /> Selected
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-lg border border-[#0B2341] px-2.5 py-1 text-[11.5px] font-semibold text-[#0B2341]">
                      <Link2 className="h-3.5 w-3.5" /> Select
                    </span>
                  )}
                </span>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
