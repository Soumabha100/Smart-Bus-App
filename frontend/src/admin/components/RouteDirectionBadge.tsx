import { ArrowDownLeft, ArrowLeftRight, ArrowRight, ArrowUpRight, RefreshCw } from 'lucide-react'

export function RouteDirectionBadge({ direction }: { direction?: unknown }) {
  const dir = String(direction ?? 'UP').trim().toUpperCase()

  if (dir === 'CIRCULAR') {
    return (
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap px-2.5 py-0.5 rounded-md text-[11px] font-semibold bg-[#0B2341] text-white">
        <RefreshCw className="w-3 h-3" />
        <span>CIRCULAR</span>
      </span>
    )
  }

  if (dir === 'DOWN') {
    return (
      <span className="inline-flex items-center gap-1 whitespace-nowrap px-2 py-0.5 rounded-md text-[11px] font-medium bg-[#F5F3EF] text-[#44474E] border border-[#E5E2DC]">
        <ArrowDownLeft className="w-3 h-3" />
        <span>DOWN</span>
      </span>
    )
  }

  if (dir === 'BIDIRECTIONAL') {
    return (
      <span className="inline-flex items-center gap-1 whitespace-nowrap px-2 py-0.5 rounded-md text-[11px] font-medium bg-[#0B2341]/5 text-[#0B2341] border border-[#0B2341]/15">
        <ArrowLeftRight className="w-3 h-3" />
        <span>Bidirectional</span>
      </span>
    )
  }

  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap px-2 py-0.5 rounded-md text-[11px] font-medium bg-[#F5F3EF] text-[#000D21] border border-[#E5E2DC]">
      <ArrowUpRight className="w-3 h-3 text-[#0B2341]" />
      <span>UP</span>
    </span>
  )
}

export function RouteCorridorText({
  origin,
  destination,
  direction,
}: {
  origin?: unknown
  destination?: unknown
  direction?: unknown
}) {
  const dir = String(direction ?? 'UP').trim().toUpperCase()
  const isTwoWay = dir === 'CIRCULAR' || dir === 'BIDIRECTIONAL'
  const orig = origin ? String(origin) : '—'
  const dest = destination ? String(destination) : '—'

  return (
    <div className="flex items-center gap-1.5 min-w-0 font-medium text-[#000D21]">
      <span className="truncate" title={orig}>
        {orig}
      </span>
      {isTwoWay ? (
        <ArrowLeftRight className="w-3.5 h-3.5 text-[#A04100] shrink-0" aria-label="Bidirectional" />
      ) : (
        <ArrowRight className="w-3.5 h-3.5 text-[#44474E]/70 shrink-0" aria-label="to" />
      )}
      <span className="truncate" title={dest}>
        {dest}
      </span>
    </div>
  )
}
