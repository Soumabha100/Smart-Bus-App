import { useCallback, useEffect, useState, type FC } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  CalendarDays,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Info,
  Loader2,
  MapPin,
  RefreshCw,
  Share2,
  X,
} from 'lucide-react';
import {
  fetchCatalogRouteDetail,
  formatDepartureWindow,
  formatDurationMinutes,
  formatFrequency,
  type BusRouteDetail,
} from '../../api/catalogApi';
import {
  getBookingWindowEnd,
  getBookingWindowStart,
  getDefaultJourneyDate,
} from '../results/journeyDate';

interface RouteDetailModalProps {
  routeId: string | null;
  highlightedStopId?: string | null;
  highlightedQuery?: string | null;
  onSelectRouteId: (routeId: string) => void;
  onClose: () => void;
}

function getPermissionPillClass(label: string): string {
  if (label === 'Boarding only') {
    return 'bg-[#E3F6EC] text-[#00522C] border-[#00522C]/20';
  }
  if (label === 'Drop-off only') {
    return 'bg-[#FFF4E5] text-accent border-[#FC7728]/30';
  }
  if (label === 'Boarding & drop-off') {
    return 'bg-[#F5F3EF] text-brand border-[#EAE8E4]';
  }
  return 'bg-[#FFF8F6] text-danger border-danger/20';
}

export const RouteDetailModal: FC<RouteDetailModalProps> = ({
  routeId,
  highlightedStopId,
  highlightedQuery,
  onSelectRouteId,
  onClose,
}) => {
  const navigate = useNavigate();
  const [detail, setDetail] = useState<BusRouteDetail | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [showCoordsMap, setShowCoordsMap] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [journeyDate, setJourneyDate] = useState(() => getDefaultJourneyDate());

  const handleClose = useCallback(() => {
    if (isClosing) return;
    setIsClosing(true);
    window.setTimeout(() => {
      onClose();
      setIsClosing(false);
    }, 180);
  }, [isClosing, onClose]);

  useEffect(() => {
    if (!routeId) return;
    const controller = new AbortController();
    Promise.resolve().then(() => {
      if (controller.signal.aborted) return;
      setIsLoading(true);
      setError(null);
      setShowCoordsMap(false);
    });

    fetchCatalogRouteDetail(routeId, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setDetail(res);
        }
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted && (err as { name?: string })?.name !== 'AbortError') {
          setError(err instanceof Error ? err.message : 'Unable to load route details.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      });

    return () => controller.abort();
  }, [routeId, reloadNonce]);

  useEffect(() => {
    if (!routeId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [routeId, handleClose]);

  useEffect(() => {
    if (!routeId) return;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = originalOverflow;
    };
  }, [routeId]);

  if (!routeId) return null;

  const handleCopyShareUrl = () => {
    const shareUrl = `${window.location.origin}/routes?routeId=${encodeURIComponent(routeId)}`;
    navigator.clipboard
      ?.writeText(shareUrl)
      .then(() => {
        setCopiedLink(true);
        window.setTimeout(() => setCopiedLink(false), 1800);
      })
      .catch(() => {});
  };

  const handleBookingHandoff = () => {
    if (!detail?.bookingHandoff.supported) return;
    const params = new URLSearchParams({
      from: detail.bookingHandoff.fromCity || '',
      to: detail.bookingHandoff.toCity || '',
      date: journeyDate,
    });
    onClose();
    navigate(`/results?${params.toString()}`, {
      state: {
        from: detail.bookingHandoff.fromCity,
        to: detail.bookingHandoff.toCity,
        date: journeyDate,
      },
    });
  };

  const normQuery = highlightedQuery?.trim().toLowerCase() || '';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="route-detail-modal-title"
      onClick={handleClose}
      className={`fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-[#000D21]/35 backdrop-blur-sm ${
        isClosing ? 'animate-modal-backdrop-out' : 'animate-modal-backdrop-in'
      }`}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-2xl max-h-[88vh] bg-[#FBF9F5] rounded-3xl border border-[#EAE8E4] shadow-[0_24px_64px_rgba(11,35,65,0.14)] flex flex-col overflow-hidden ${
          isClosing ? 'animate-modal-scale-out' : 'animate-modal-scale-in'
        }`}
      >
        {/* Warm Light Brand Header */}
        <header
          className="px-5 sm:px-6 pt-5 pb-4 border-b border-[#EAE8E4] space-y-3 shrink-0"
          style={{
            background: 'linear-gradient(180deg, #FFF7F0 0%, #FFFFFF 100%)',
          }}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
              <span className="text-xs font-extrabold px-2.5 py-0.5 rounded-lg bg-[#FFF4E5] border border-[#FC7728]/35 text-accent tabular-nums">
                {detail?.publicRouteNumber ?? 'Route'}
              </span>

              {detail?.isAc && (
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#E3F6EC] text-[#00522C]">
                  AC
                </span>
              )}

              {detail && (
                <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[#F5F3EF] text-ink-muted">
                  {detail.serviceType}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopyShareUrl}
                title="Copy shareable route link"
                className="h-8 px-3 rounded-full bg-white border border-[#EAE8E4] hover:border-[#FC7728]/50 hover:bg-[#FFF7F0] inline-flex items-center gap-1.5 text-[11px] font-bold text-brand transition-colors cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5 text-accent" />
                <span>{copiedLink ? 'Copied' : 'Share'}</span>
              </button>

              <button
                type="button"
                onClick={handleClose}
                aria-label="Close route details"
                className="w-8 h-8 rounded-full bg-white border border-[#EAE8E4] hover:border-[#FC7728]/50 hover:bg-[#FFF7F0] flex items-center justify-center text-brand transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="space-y-1">
            <h2
              id="route-detail-modal-title"
              className="text-lg sm:text-xl font-extrabold text-brand leading-snug tracking-tight"
            >
              {detail
                ? `${detail.originStopName} \u2192 ${detail.destinationStopName}`
                : 'Loading route timeline...'}
            </h2>
            {detail && (
              <p className="text-xs text-ink-muted font-medium">
                {detail.operatorName} · {detail.directionLabel}
              </p>
            )}
          </div>

          {/* Compact Inline Direction Switcher (Only if DB has reliable reverse record) */}
          {detail?.reverseDirection && (
            <div className="pt-0.5 flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center rounded-xl bg-[#F5F3EF] p-1 border border-[#EAE8E4]">
                <span className="px-3 py-1 rounded-lg bg-white text-xs font-extrabold text-brand shadow-2xs">
                  {detail.directionLabel}
                </span>
                <button
                  type="button"
                  onClick={() => onSelectRouteId(detail.reverseDirection!.routeId)}
                  className="px-3 py-1 rounded-lg text-xs font-semibold text-ink-muted hover:text-accent transition-colors cursor-pointer"
                >
                  {detail.reverseDirection.directionLabel}
                </button>
              </div>
            </div>
          )}
        </header>

        {/* Scrollable Body */}
        <div className="p-5 sm:p-6 overflow-y-auto flex-1 space-y-4">
          {isLoading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-xs text-ink-muted">
              <Loader2 className="w-5 h-5 animate-spin text-[#FC7728]" />
              <span>Loading stops...</span>
            </div>
          ) : error ? (
            <div className="p-5 rounded-2xl border border-danger/20 bg-white text-center space-y-3">
              <p className="text-xs sm:text-sm font-semibold text-danger">{error}</p>
              <button
                type="button"
                onClick={() => setReloadNonce((n) => n + 1)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B2341] text-white text-xs font-bold cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry</span>
              </button>
            </div>
          ) : detail ? (
            <>
              {/* Coverage Note if Partial */}
              {detail.dataQualityNotes.length > 0 && (
                <div className="rounded-2xl border border-[#FC7728]/30 bg-[#FFF7F0] px-4 py-3 flex items-start gap-2.5 text-xs text-ink-muted">
                  <Info className="w-4 h-4 text-accent shrink-0 mt-0.5" />
                  <p className="leading-relaxed">{detail.dataQualityNotes[0]}</p>
                </div>
              )}

              {/* Concise Vertical Stop Timeline */}
              <section aria-label="Stops in travel order" className="space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <h3 className="font-extrabold uppercase tracking-wider text-ink-muted">
                    {detail.stops.length > 0
                      ? `Stops in travel order · ${detail.stops.length}`
                      : 'Endpoints'}
                  </h3>
                  {detail.stops.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowCoordsMap((prev) => !prev)}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-accent hover:text-brand transition-colors cursor-pointer"
                    >
                      <MapPin className="w-3 h-3" />
                      <span>{showCoordsMap ? 'Hide map pins' : 'Map pins'}</span>
                      {showCoordsMap ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>
                  )}
                </div>

                {detail.stops.length > 0 ? (
                  <ol className="relative space-y-2">
                    {detail.stops.map((stop, idx) => {
                      const isFirst = idx === 0;
                      const isLast = idx === detail.stops.length - 1;
                      const isMatchedStop =
                        (highlightedStopId && stop.stopId === highlightedStopId) ||
                        (!highlightedStopId &&
                          normQuery.length >= 2 &&
                          (stop.stopName.toLowerCase().includes(normQuery) ||
                            stop.locality.toLowerCase().includes(normQuery)));

                      return (
                        <li
                          key={`${stop.stopSequence}-${stop.stopId}`}
                          className="relative flex items-start gap-3"
                        >
                          {!isLast && (
                            <span
                              aria-hidden="true"
                              className="absolute left-[13px] top-7 bottom-[-10px] w-px bg-[#EAE8E4]"
                            />
                          )}
                          <span
                            className={`w-7 h-7 rounded-full text-[11px] font-extrabold flex items-center justify-center shrink-0 border tabular-nums transition-colors ${
                              isMatchedStop
                                ? 'bg-[#FC7728] border-[#FC7728] text-white'
                                : isFirst
                                  ? 'bg-[#FFF4E5] border-[#FC7728] text-accent'
                                  : isLast
                                    ? 'bg-[#E3F6EC] border-[#00522C]/35 text-[#00522C]'
                                    : 'bg-white border-[#EAE8E4] text-brand'
                            }`}
                          >
                            {stop.stopSequence}
                          </span>

                          <div
                            className={`flex-1 min-w-0 rounded-xl border px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 transition-colors ${
                              isMatchedStop
                                ? 'border-[#FC7728] bg-[#FFF7F0]'
                                : 'border-[#EAE8E4] bg-white hover:border-[#EAE8E4]/80'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-xs sm:text-sm font-bold text-ink-strong">
                                  {stop.stopName}
                                </span>
                                {isMatchedStop && (
                                  <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-[#FFF4E5] text-accent border border-[#FC7728]/30">
                                    Matched
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-ink-muted mt-0.5">
                                {stop.locality}, {stop.district}
                                {(isFirst || isLast) && ` · ${stop.role}`}
                              </p>

                              {showCoordsMap && (
                                <a
                                  href={`https://www.openstreetmap.org/?mlat=${stop.latitude}&mlon=${stop.longitude}#map=15/${stop.latitude}/${stop.longitude}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-accent hover:underline tabular-nums"
                                >
                                  <span>
                                    {Number(stop.latitude).toFixed(4)}, {Number(stop.longitude).toFixed(4)}
                                  </span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              )}
                            </div>

                            <span
                              className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border shrink-0 self-start sm:self-center ${getPermissionPillClass(
                                stop.boardingLabel
                              )}`}
                            >
                              {stop.boardingLabel}
                            </span>
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="rounded-xl border border-[#EAE8E4] bg-white p-3.5">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-accent block">
                        Origin
                      </span>
                      <p className="text-xs font-extrabold text-brand mt-0.5">
                        {detail.originStopName}
                      </p>
                      <p className="text-[11px] text-ink-muted">
                        {detail.originLocality}, {detail.originDistrict}
                      </p>
                    </div>
                    <div className="rounded-xl border border-[#EAE8E4] bg-white p-3.5">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#00522C] block">
                        Terminus
                      </span>
                      <p className="text-xs font-extrabold text-brand mt-0.5">
                        {detail.destinationStopName}
                      </p>
                      <p className="text-[11px] text-ink-muted">
                        {detail.destinationLocality}, {detail.destinationDistrict}
                      </p>
                    </div>
                  </div>
                )}

                {detail.viaSummary && (
                  <p className="rounded-xl bg-white border border-[#EAE8E4] px-3.5 py-2.5 text-[11px] text-ink-muted leading-relaxed">
                    <span className="font-bold text-brand">Corridor note: </span>
                    <span>{detail.viaSummary}</span>
                  </p>
                )}
              </section>

              {/* Compact Schedule Reference Strip */}
              <section className="rounded-2xl border border-[#EAE8E4] bg-white px-4 py-3 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-ink-muted block">
                    Window
                  </span>
                  <span className="font-bold text-brand tabular-nums">
                    {formatDepartureWindow(detail.firstDeparture, detail.lastDeparture)}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-ink-muted block">
                    Frequency
                  </span>
                  <span className="font-bold text-brand tabular-nums">
                    {formatFrequency(detail.frequencyMinMinutes)}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-ink-muted block">
                    Duration
                  </span>
                  <span className="font-bold text-brand tabular-nums">
                    {formatDurationMinutes(detail.typicalDurationMinutes)}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-ink-muted block">
                    Ref. Fare
                  </span>
                  <span className="font-bold text-brand tabular-nums">
                    {detail.minFareInr !== null ? `From \u20B9${detail.minFareInr}` : 'Not listed'}
                  </span>
                </div>
              </section>
            </>
          ) : null}
        </div>

        {/* Light Warm Action Footer */}
        {detail && !isLoading && !error && (
          <footer className="px-5 sm:px-6 py-3.5 bg-white border-t border-[#EAE8E4] shrink-0">
            {detail.bookingHandoff.supported ? (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-brand">Find buses for a date</p>
                  <p className="text-[11px] text-ink-muted truncate">
                    Searches dated trips on this city corridor.
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <label className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#EAE8E4] bg-[#FBF9F5] text-xs font-bold text-brand">
                    <CalendarDays className="w-3.5 h-3.5 text-[#FC7728] shrink-0" />
                    <span className="sr-only">Travel date</span>
                    <input
                      type="date"
                      value={journeyDate}
                      min={getBookingWindowStart()}
                      max={getBookingWindowEnd()}
                      onChange={(e) => setJourneyDate(e.target.value)}
                      className="bg-transparent focus:outline-none text-xs font-bold text-brand tabular-nums"
                    />
                  </label>

                  <button
                    type="button"
                    onClick={handleBookingHandoff}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B2341] hover:bg-[#000D21] text-white text-xs font-extrabold transition-colors cursor-pointer"
                  >
                    <span>{detail.bookingHandoff.label}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-[11px] text-ink-muted font-medium">
                Directory timetable reference — online date booking is not listed for this direction.
              </p>
            )}
          </footer>
        )}
      </div>
    </div>
  );
};
