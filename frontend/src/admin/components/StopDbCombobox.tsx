import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, Database, PlusCircle, Search } from 'lucide-react'
import { scoreStopCandidate, type CatalogStopOption } from '../utils/smartBusAutoAssign'

interface StopDbComboboxProps {
  matched: boolean
  selectedStopId: string
  selectedStopName: string
  rawQuery: string
  catalogStops: CatalogStopOption[]
  onSelectCatalogStop: (stop: CatalogStopOption) => void
  onSelectCreateNew: () => void
}

export function StopDbCombobox({
  matched,
  selectedStopId,
  selectedStopName,
  rawQuery,
  catalogStops,
  onSelectCatalogStop,
  onSelectCreateNew,
}: StopDbComboboxProps) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const containerRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('mousedown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    window.setTimeout(() => inputRef.current?.focus(), 20)
    return () => {
      window.removeEventListener('mousedown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const rankedStops = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (q) {
      return catalogStops
        .map((s) => {
          const baseScore = scoreStopCandidate(q, s)
          const directHit =
            s.stopName.toLowerCase().includes(q) ||
            s.locality.toLowerCase().includes(q) ||
            s.district.toLowerCase().includes(q) ||
            s.stopId.toLowerCase().includes(q)
          return { s, score: directHit ? Math.max(baseScore, 10) : baseScore }
        })
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score || a.s.stopName.localeCompare(b.s.stopName))
        .slice(0, 60)
        .map((x) => x.s)
    }

    // When search box is empty, rank related stops to rawQuery first, followed by alphabetical catalog
    const rawNorm = rawQuery.trim().toLowerCase()
    return [...catalogStops]
      .sort((a, b) => {
        const sa = rawNorm ? scoreStopCandidate(rawNorm, a) : 0
        const sb = rawNorm ? scoreStopCandidate(rawNorm, b) : 0
        if (sa !== sb) return sb - sa
        return a.stopName.localeCompare(b.stopName)
      })
      .slice(0, 80)
  }, [catalogStops, search, rawQuery])

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className={`w-full sm:w-auto min-w-[240px] max-w-full inline-flex items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold transition-colors cursor-pointer ${
          matched
            ? 'bg-white border-[#D4D6DE] text-[#0B2341] hover:border-[#0B2341]'
            : 'bg-white border-[#FC7728]/55 text-[#0B2341] hover:border-[#0B2341]'
        }`}
      >
        <span className="inline-flex items-center gap-1.5 min-w-0">
          <Database className={`w-3.5 h-3.5 shrink-0 ${matched ? 'text-[#16834A]' : 'text-[#A04100]'}`} />
          <span className="truncate">
            {matched
              ? `DB Stop: ${selectedStopName}`
              : 'Select existing stop from database…'}
          </span>
        </span>
        <ChevronDown className={`w-3.5 h-3.5 text-[#526174] shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="absolute left-0 mt-1.5 w-[310px] sm:w-[340px] max-w-[85vw] rounded-2xl bg-white border border-[#D4D6DE] shadow-[0_18px_40px_-12px_rgba(11,35,65,0.22)] z-30 overflow-hidden">
          <div className="p-2 border-b border-[#EAE8E4] bg-[#FBF9F5]">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#526174] absolute left-2.5 top-2" />
              <input
                ref={inputRef}
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search stops by name, locality, district…"
                className="w-full rounded-xl border border-[#D4D6DE] bg-white pl-8 pr-2.5 py-1.5 text-xs text-[#000D21] focus:border-[#0B2341] focus:outline-none"
              />
            </div>
          </div>

          <div className="p-1.5 border-b border-[#EAE8E4] bg-[#FFF7F0]/65">
            <button
              type="button"
              onClick={() => {
                onSelectCreateNew()
                setOpen(false)
                setSearch('')
              }}
              className={`w-full flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-bold transition-colors cursor-pointer ${
                !matched
                  ? 'bg-[#FFDBCB]/75 text-[#A04100]'
                  : 'text-[#A04100] hover:bg-[#FFDBCB]/45'
              }`}
            >
              <span className="inline-flex items-center gap-1.5 min-w-0">
                <PlusCircle className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Create new stop “{rawQuery || selectedStopName}”</span>
              </span>
              {!matched && <Check className="w-3.5 h-3.5 shrink-0" />}
            </button>
          </div>

          <div className="max-h-56 overflow-y-auto admin-table-scroll divide-y divide-[#F0EFEA]">
            {rankedStops.length === 0 ? (
              <div className="p-4 text-center text-xs text-[#526174]">
                No database stop matches “{search}”. Use <strong>Create new stop</strong> above.
              </div>
            ) : (
              rankedStops.map((st) => {
                const isSelected = matched && st.stopId === selectedStopId
                return (
                  <button
                    key={st.stopId}
                    type="button"
                    onClick={() => {
                      onSelectCatalogStop(st)
                      setOpen(false)
                      setSearch('')
                    }}
                    className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      isSelected ? 'bg-[#EFF3F7]' : 'hover:bg-[#FBF9F5]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#000D21] truncate">{st.stopName}</div>
                      <div className="text-[10.5px] text-[#526174] truncate">
                        {[st.locality, st.district].filter(Boolean).join(' · ')}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-[9.5px] font-mono text-[#74777F]">{st.stopId.slice(0, 14)}</span>
                      {isSelected && <Check className="w-3.5 h-3.5 text-[#16834A]" />}
                    </div>
                  </button>
                )
              })
            )}
          </div>
        </div>
      )}
    </div>
  )
}
