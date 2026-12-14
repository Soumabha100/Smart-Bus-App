import { BusFront } from 'lucide-react'

export function OneGoBrandMark({
  compact = false,
  showSubtitle = true,
}: {
  compact?: boolean
  showSubtitle?: boolean
}) {
  return (
    <div className={`flex items-center select-none ${compact ? 'justify-center' : 'gap-2.5 min-w-0'}`}>
      <div
        className={`${
          showSubtitle ? 'w-9 h-9 rounded-xl' : 'w-8 h-8 rounded-lg'
        } bg-[#0B2341] text-white flex items-center justify-center shrink-0`}
      >
        <BusFront className="w-[18px] h-[18px]" strokeWidth={1.75} aria-hidden="true" />
      </div>
      {!compact && (
        <div className="leading-tight min-w-0">
          <div className="flex items-center gap-1.5 whitespace-nowrap">
            <span
              className={`${
                showSubtitle ? 'font-extrabold text-[#0B2341]' : 'font-semibold text-[#000D21]'
              } text-[14px] tracking-tight`}
            >
              One Go Bus
            </span>
            <span
              className={`text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded ${
                showSubtitle ? 'text-[#A04100] bg-[#FFDBCB]' : 'bg-[#F3F1EC] text-[#44474E]'
              }`}
            >
              Admin
            </span>
          </div>
          {showSubtitle && (
            <p className="text-[10.5px] text-[#44474E] font-medium whitespace-nowrap truncate">
              Catalog Operations
            </p>
          )}
        </div>
      )}
    </div>
  )
}

export function KolkataSkylineMotif() {
  return (
    <svg
      viewBox="0 0 480 84"
      className="w-full h-16 text-[#0B2341]/18 pointer-events-none select-none"
      fill="none"
      aria-hidden="true"
    >
      {/* Subtle Howrah Bridge + Victoria Memorial silhouette for local login */}
      <path d="M12 74 H468" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M42 74 L68 24 L94 74" stroke="currentColor" strokeWidth="1.6" />
      <path d="M150 74 L176 24 L202 74" stroke="currentColor" strokeWidth="1.6" />
      <path d="M68 24 Q122 6 176 24" stroke="#FC7728" strokeOpacity="0.45" strokeWidth="1.5" />
      <path d="M52 54 H192" stroke="currentColor" strokeWidth="1.3" />
      {/* Victoria dome silhouette */}
      <path d="M298 74 V50 H382 V74" stroke="currentColor" strokeWidth="1.5" />
      <path d="M322 50 C322 30, 358 30, 358 50" stroke="currentColor" strokeWidth="1.5" />
      <path d="M340 31 V20" stroke="#FC7728" strokeOpacity="0.55" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="426" cy="24" r="9" fill="#FC7728" fillOpacity="0.22" />
    </svg>
  )
}
