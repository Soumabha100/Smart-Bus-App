import type { FC } from 'react';
import { ArrowRight, Bus, Info, MapPin, Sparkles } from 'lucide-react';
import type { CatalogRouteSummary } from '../../api/catalogApi';

interface RouteCardProps {
  route: CatalogRouteSummary;
  onViewRoute: (route: CatalogRouteSummary) => void;
}

function getPermissionChipStyle(label: string): string {
  if (label === 'Boarding only') {
    return 'bg-[#E3F6EC] text-[#00522C] border-[#00522C]/25';
  }
  if (label === 'Drop-off only') {
    return 'bg-[#FFF4E5] text-accent border-[#FC7728]/30';
  }
  if (label === 'Boarding & drop-off') {
    return 'bg-[#F5F3EF] text-brand border-[#EAE8E4]';
  }
  return 'bg-[#F5F3EF] text-ink-muted border-[#EAE8E4]';
}

export const RouteCard: FC<RouteCardProps> = ({ route, onViewRoute }) => {
  const isViaOnlyMatch = route.matchSource === 'VIA_DESCRIPTION';
  const extraStopsCount = Math.max(0, route.listedStopCount - route.previewStops.length);

  return (
    <article className="min-w-0 bg-surface rounded-2xl border border-[#EAE8E4] hover:border-[#FC7728]/55 hover:shadow-[0_10px_28px_rgba(11,35,65,0.08)] transition-all p-4 sm:p-5 flex flex-col justify-between gap-4">
      <div className="min-w-0 space-y-3">
        {/* Top Metadata Row: Public Route Code + Direction + Category Badges */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <span className="text-xs font-extrabold px-2.5 py-0.5 rounded-md bg-[#0B2341] text-white tabular-nums">
              {route.publicRouteNumber}
            </span>
            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#FFF4E5] text-accent border border-[#FC7728]/25 truncate max-w-[200px]">
              {route.directionLabel}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {route.isAc && (
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#E3F6EC] text-[#00522C] inline-flex items-center gap-1">
                <Sparkles className="w-2.5 h-2.5" aria-hidden="true" />
                <span>AC</span>
              </span>
            )}
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#F5F3EF] text-ink-muted border border-[#EAE8E4]">
              {route.serviceType}
            </span>
          </div>
        </div>

        {/* Primary Route Headline: Endpoints in Travel Order + Operator */}
        <div className="min-w-0">
          <h3 className="text-[15px] sm:text-base font-extrabold text-ink-strong leading-snug">
            <span>{route.originStopName}</span>
            <span className="mx-1.5 text-accent font-bold" aria-hidden="true">
              →
            </span>
            <span>{route.destinationStopName}</span>
          </h3>
          <p className="text-xs text-ink-muted font-medium mt-1 truncate">
            {route.operatorName} · {route.serviceCategory}
          </p>
        </div>

        {/* Search Match Explanation & Boarding/Drop-off Permission */}
        {route.matchReason && (
          <div
            className={`rounded-xl px-3 py-2 border flex flex-wrap items-center justify-between gap-2 text-xs ${
              isViaOnlyMatch
                ? 'bg-[#F5F3EF]/85 border-[#EAE8E4] text-ink-muted'
                : 'bg-[#FBF9F5] border-[#FC7728]/30 text-brand'
            }`}
          >
            <div className="inline-flex items-center gap-1.5 min-w-0">
              {isViaOnlyMatch ? (
                <Info className="w-3.5 h-3.5 text-ink-muted shrink-0" aria-hidden="true" />
              ) : (
                <MapPin className="w-3.5 h-3.5 text-[#FC7728] shrink-0" aria-hidden="true" />
              )}
              <span className="font-semibold truncate">{route.matchReason}</span>
            </div>

            {route.matchedStopBoardingLabel && (
              <span
                className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border shrink-0 ${getPermissionChipStyle(
                  route.matchedStopBoardingLabel
                )}`}
              >
                {route.matchedStopBoardingLabel}
              </span>
            )}
          </div>
        )}

        {/* Recorded Stops Preview OR Descriptive Corridor Text */}
        {route.previewStops.length > 0 ? (
          <div className="text-[11px] text-ink-muted leading-relaxed bg-[#FBF9F5] border border-[#EAE8E4] rounded-xl px-3 py-2">
            <span className="font-bold text-brand mr-1.5">Listed stops:</span>
            <span>{route.previewStops.join(' · ')}</span>
            {extraStopsCount > 0 && (
              <span className="font-semibold text-accent ml-1.5">
                +{extraStopsCount} more
              </span>
            )}
          </div>
        ) : route.viaSummary ? (
          <div className="text-[11px] text-ink-muted leading-relaxed bg-[#FBF9F5] border border-[#EAE8E4] rounded-xl px-3 py-2 truncate">
            <span className="font-bold text-brand mr-1">Route description:</span>
            <span>Via {route.viaSummary}</span>
          </div>
        ) : (
          <div className="text-[11px] text-ink-muted bg-[#FBF9F5] border border-[#EAE8E4] rounded-xl px-3 py-2">
            Origin and terminus recorded; intermediate stops not yet itemized.
          </div>
        )}
      </div>

      {/* Primary Action Row */}
      <div className="pt-3 border-t border-[#EAE8E4] flex flex-wrap items-center justify-between gap-2.5">
        <span className="text-[11px] text-ink-muted font-medium inline-flex items-center gap-1.5">
          <Bus className="w-3.5 h-3.5 text-ink-muted/80" aria-hidden="true" />
          <span>
            {route.listedStopCount > 0
              ? `${route.listedStopCount} listed stop visits`
              : `${route.originDistrict} → ${route.destinationDistrict}`}
          </span>
        </span>

        <button
          type="button"
          onClick={() => onViewRoute(route)}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#0B2341] hover:bg-[#000D21] text-white text-xs font-bold transition-colors cursor-pointer"
        >
          <span>View route</span>
          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>
    </article>
  );
};
