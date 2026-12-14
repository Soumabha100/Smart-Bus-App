import { ExternalLink, MapPin } from 'lucide-react'

interface StopLocationPreviewProps {
  stopName: string
  latitude: string
  longitude: string
}

function parseCoordinate(raw: string): number | null {
  if (!raw.trim()) return null
  const num = Number(raw)
  return Number.isFinite(num) ? num : null
}

/**
 * Lightweight, zero-dependency schematic West Bengal coordinate preview.
 * Lazy-loaded inside StopFormModal only when the modal opens.
 */
export default function StopLocationPreview({
  stopName,
  latitude,
  longitude,
}: StopLocationPreviewProps) {
  const latNum = parseCoordinate(latitude)
  const lngNum = parseCoordinate(longitude)

  const hasBoth = latNum !== null && lngNum !== null
  const isValid =
    hasBoth && latNum >= -90 && latNum <= 90 && lngNum >= -180 && lngNum <= 180

  // Subtle schematic pin positioning centered around Kolkata/West Bengal (22.5726, 88.3639)
  const offsetX = isValid
    ? Math.max(-36, Math.min(36, ((lngNum - 88.3639) / 1.5) * 32))
    : 0
  const offsetY = isValid
    ? Math.max(-28, Math.min(28, -((latNum - 22.5726) / 1.5) * 24))
    : 0

  const formattedCoords = isValid
    ? `${latNum.toFixed(4)}, ${lngNum.toFixed(4)}`
    : hasBoth
      ? 'Invalid range'
      : 'Coordinates not set'

  const openMapHref = isValid
    ? `https://www.openstreetmap.org/?mlat=${latNum}&mlon=${lngNum}#map=16/${latNum}/${lngNum}`
    : undefined

  return (
    <div className="lg:col-span-5 flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h3 className="text-[12px] font-semibold uppercase tracking-wider text-[#44474E]">
          Location Preview
        </h3>
        {openMapHref ? (
          <a
            href={openMapHref}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[12px] font-medium text-[#0B2341] hover:underline inline-flex items-center gap-1 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341]"
          >
            <span>Open Map</span>
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          </a>
        ) : (
          <span className="text-[12px] text-[#44474E]/60 inline-flex items-center gap-1">
            <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Awaiting GPS</span>
          </span>
        )}
      </div>

      <div
        className="flex-1 min-h-[260px] rounded-xl border border-[#E5E2DC] relative overflow-hidden flex flex-col justify-between p-4"
        style={{
          backgroundColor: '#F5F3EF',
          backgroundImage:
            'linear-gradient(to right, rgba(11, 35, 65, 0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(11, 35, 65, 0.06) 1px, transparent 1px)',
          backgroundSize: '24px 24px',
        }}
      >
        {/* Subtle schematic West Bengal corridor lines */}
        <svg
          aria-hidden="true"
          className="absolute inset-0 w-full h-full opacity-35 pointer-events-none"
          viewBox="0 0 400 280"
          preserveAspectRatio="none"
        >
          <path
            d="M0 175 Q 140 155, 220 130 T 400 95"
            fill="none"
            stroke="#0B2341"
            strokeWidth="2"
            strokeDasharray="4 4"
          />
          <path
            d="M160 0 Q 185 130, 210 280"
            fill="none"
            stroke="#A04100"
            strokeWidth="1.5"
            opacity="0.5"
          />
        </svg>

        {/* GPS Status Pill */}
        <div className="relative z-10 inline-flex items-center self-start gap-1.5 px-2.5 py-1 rounded-lg bg-white/95 border border-[#E5E2DC] text-[12px] font-medium text-[#000D21] shadow-xs">
          <span
            className={`w-2 h-2 rounded-full ${
              isValid
                ? 'bg-[#00522C]'
                : hasBoth
                  ? 'bg-[#BA1A1A]'
                  : 'bg-[#A04100]'
            }`}
          />
          <span>
            {isValid
              ? 'GPS Verified'
              : hasBoth
                ? 'Out-of-Range Coordinates'
                : 'GPS Pending'}
          </span>
        </div>

        {/* Positioned Location Marker */}
        <div
          className="relative z-10 self-center flex flex-col items-center transition-transform duration-200"
          style={{ transform: `translate(${offsetX}px, ${offsetY}px)` }}
        >
          <div className="px-2.5 py-1 rounded-md bg-[#0B2341] text-white text-[11px] font-semibold shadow-md mb-1.5 max-w-[180px] truncate">
            {stopName.trim() || 'Bus Stop Pin'}
          </div>
          <div
            className={`w-8 h-8 rounded-full flex items-center justify-center ${
              isValid ? 'bg-[#A04100]/15' : 'bg-[#44474E]/15'
            }`}
          >
            <div
              className={`w-3.5 h-3.5 rounded-full border-2 border-white shadow ${
                isValid ? 'bg-[#A04100]' : 'bg-[#44474E]'
              }`}
            />
          </div>
        </div>

        {/* Bottom Coordinates Strip */}
        <div className="relative z-10 flex items-center justify-between bg-white/95 border border-[#E5E2DC] rounded-lg px-3 py-2 text-[12px]">
          <span className="text-[#44474E]">Coordinates</span>
          <code className="font-mono font-medium text-[#000D21] tabular-nums">
            {formattedCoords}
          </code>
        </div>
      </div>
    </div>
  )
}
