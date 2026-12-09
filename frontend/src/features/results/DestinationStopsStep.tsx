import { useMemo, useState, type FC } from 'react';
import { ArrowRight, Check, ChevronDown, RefreshCw } from 'lucide-react';
import stopsCorridorIllustration from '../../assets/stops-corridor-illustration.webp';
import type { BusRouteDetail } from '../../api/catalogApi';
import { parseDurationMinutes, parseTimeMinutes } from './journeyDate';
import type { BusTicket } from './types';
import type { SelectedSeatInfo } from './SeatSelectionModal';
import { StopPointDropdown, type StopPointOption } from './StopPointDropdown';

const DEFAULT_STOPS_VECTOR_ART = stopsCorridorIllustration;

interface DestinationStopsStepProps {
  ticket: BusTicket;
  selectedSeats: SelectedSeatInfo[];
  originCity: string;
  destinationCity: string;
  journeyDateDisplay: string;
  routeDetail: BusRouteDetail | null;
  isLoadingRoute: boolean;
  routeError: string | null;
  onRetryLoadRoute: () => void;
  selectedBoardingId: string;
  selectedDroppingId: string;
  onSelectBoardingId: (stopId: string) => void;
  onSelectDroppingId: (stopId: string) => void;
  onBackToSeats: () => void;
  onConfirmStops: (selection: {
    boarding: StopPointOption;
    dropping: StopPointOption;
  }) => void;
  /** Optional custom static vector illustration image URL/import */
  illustrationSrc?: string;
}

interface TimelineStopRow {
  stopId: string;
  stopSequence: number;
  stopName: string;
  locality: string;
  district: string;
  pickupAllowed: boolean;
  dropoffAllowed: boolean;
  boardingLabel: string;
}

export const DestinationStopsStep: FC<DestinationStopsStepProps> = ({
  ticket,
  selectedSeats,
  originCity,
  destinationCity,
  journeyDateDisplay,
  routeDetail,
  isLoadingRoute,
  routeError,
  onRetryLoadRoute,
  selectedBoardingId,
  selectedDroppingId,
  onSelectBoardingId,
  onSelectDroppingId,
  onBackToSeats,
  onConfirmStops,
  illustrationSrc = DEFAULT_STOPS_VECTOR_ART,
}) => {
  const [expandedStopId, setExpandedStopId] = useState<string | null>(null);
  const [mobileRouteOpen, setMobileRouteOpen] = useState(false);

  const fallbackOrigin = useMemo<TimelineStopRow>(
    () => ({
      stopId: ticket.routeId ? `${ticket.routeId}-orig` : 'origin-fallback',
      stopSequence: 1,
      stopName: ticket.originStation,
      locality: ticket.originDetails.split(',')[0]?.trim() || originCity,
      district: ticket.originDetails.split(',')[1]?.trim() || '',
      pickupAllowed: true,
      dropoffAllowed: false,
      boardingLabel: 'Boarding only',
    }),
    [ticket, originCity]
  );

  const fallbackDest = useMemo<TimelineStopRow>(
    () => ({
      stopId: ticket.routeId ? `${ticket.routeId}-dest` : 'dest-fallback',
      stopSequence: 2,
      stopName: ticket.destinationStation,
      locality: ticket.destinationDetails.split(',')[0]?.trim() || destinationCity,
      district: ticket.destinationDetails.split(',')[1]?.trim() || '',
      pickupAllowed: false,
      dropoffAllowed: true,
      boardingLabel: 'Drop-off only',
    }),
    [ticket, destinationCity]
  );

  const allStops = useMemo<TimelineStopRow[]>(() => {
    if (routeDetail && routeDetail.stops.length > 0) {
      return [...routeDetail.stops]
        .sort((a, b) => a.stopSequence - b.stopSequence)
        .map((s) => ({
          stopId: s.stopId,
          stopSequence: s.stopSequence,
          stopName: s.stopName,
          locality: s.locality,
          district: s.district,
          pickupAllowed: s.pickupAllowed,
          dropoffAllowed: s.dropoffAllowed,
          boardingLabel: s.boardingLabel,
        }));
    }
    if (routeDetail) {
      return [
        {
          stopId: routeDetail.originStopId,
          stopSequence: 1,
          stopName: routeDetail.originStopName,
          locality: routeDetail.originLocality,
          district: routeDetail.originDistrict,
          pickupAllowed: true,
          dropoffAllowed: false,
          boardingLabel: 'Boarding only',
        },
        {
          stopId: routeDetail.destinationStopId,
          stopSequence: 2,
          stopName: routeDetail.destinationStopName,
          locality: routeDetail.destinationLocality,
          district: routeDetail.destinationDistrict,
          pickupAllowed: false,
          dropoffAllowed: true,
          boardingLabel: 'Drop-off only',
        },
      ];
    }
    return [fallbackOrigin, fallbackDest];
  }, [routeDetail, fallbackOrigin, fallbackDest]);

  const maxDropSequence = useMemo(
    () =>
      allStops
        .filter((s) => s.dropoffAllowed)
        .reduce((max, s) => Math.max(max, s.stopSequence), 0),
    [allStops]
  );

  const boardingOptions = useMemo<StopPointOption[]>(() => {
    const pickups = allStops
      .filter((s) => s.pickupAllowed && (maxDropSequence === 0 || s.stopSequence < maxDropSequence))
      .map((s) => ({
        stopId: s.stopId,
        stopSequence: s.stopSequence,
        stopName: s.stopName,
        locality: s.locality,
        district: s.district,
        badgeText: 'Board here',
      }));
    if (pickups.length > 0) return pickups;
    const first = allStops[0] ?? fallbackOrigin;
    return [
      {
        stopId: first.stopId,
        stopSequence: first.stopSequence,
        stopName: first.stopName,
        locality: first.locality,
        district: first.district,
        badgeText: 'Board here',
      },
    ];
  }, [allStops, maxDropSequence, fallbackOrigin]);

  const activeBoarding = useMemo<StopPointOption>(() => {
    const matchById = boardingOptions.find((o) => o.stopId === selectedBoardingId);
    if (matchById) return matchById;

    const searchLower = originCity.trim().toLowerCase();
    return (
      boardingOptions.find(
        (o) =>
          o.stopName.toLowerCase().includes(searchLower) ||
          o.locality.toLowerCase().includes(searchLower)
      ) ?? boardingOptions[0]
    );
  }, [boardingOptions, selectedBoardingId, originCity]);

  const droppingOptions = useMemo<StopPointOption[]>(() => {
    const dropoffs = allStops
      .filter((s) => s.dropoffAllowed && s.stopSequence > activeBoarding.stopSequence)
      .map((s) => ({
        stopId: s.stopId,
        stopSequence: s.stopSequence,
        stopName: s.stopName,
        locality: s.locality,
        district: s.district,
        badgeText: 'Get off here',
      }));
    if (dropoffs.length > 0) return dropoffs;
    const last = allStops[allStops.length - 1] ?? fallbackDest;
    return [
      {
        stopId: last.stopId,
        stopSequence: last.stopSequence,
        stopName: last.stopName,
        locality: last.locality,
        district: last.district,
        badgeText: 'Get off here',
      },
    ];
  }, [allStops, activeBoarding.stopSequence, fallbackDest]);

  const activeDropping = useMemo<StopPointOption>(() => {
    const matchById = droppingOptions.find((o) => o.stopId === selectedDroppingId);
    if (matchById) return matchById;

    const destLower = destinationCity.trim().toLowerCase();
    return (
      droppingOptions.find(
        (o) =>
          o.stopName.toLowerCase().includes(destLower) ||
          o.locality.toLowerCase().includes(destLower)
      ) ?? droppingOptions[droppingOptions.length - 1]
    );
  }, [droppingOptions, selectedDroppingId, destinationCity]);

  const totalFare = selectedSeats.reduce((sum, s) => sum + s.price, 0);

  const firstStop = allStops[0];
  const lastStop = allStops[allStops.length - 1];
  const depMins = parseTimeMinutes(ticket.departureTime);
  const durMins = parseDurationMinutes(ticket.duration);
  const arrivalDayOffset = depMins >= 0 && durMins > 0 ? Math.floor((depMins + durMins) / 1440) : 0;
  const arrivalTimeLabel = arrivalDayOffset > 0 ? `${ticket.arrivalTime} +${arrivalDayOffset}d` : ticket.arrivalTime;

  const boardingScheduledTime =
    firstStop && activeBoarding.stopId === firstStop.stopId ? ticket.departureTime : null;
  const droppingScheduledTime =
    lastStop && activeDropping.stopId === lastStop.stopId ? arrivalTimeLabel : null;

  const seatSummary =
    selectedSeats.length === 1
      ? `Seat ${selectedSeats[0].id}`
      : `Seats ${selectedSeats.map((s) => s.id).join(', ')}`;

  const tripTimingSummary =
    boardingScheduledTime && droppingScheduledTime
      ? `${ticket.departureTime} – ${arrivalTimeLabel} (${ticket.duration})`
      : boardingScheduledTime
      ? `Departs ${ticket.departureTime}`
      : droppingScheduledTime
      ? `Arrives ${arrivalTimeLabel}`
      : null;

  const handleChooseBoarding = (opt: StopPointOption) => {
    onSelectBoardingId(opt.stopId);
    if (selectedDroppingId && activeDropping.stopSequence <= opt.stopSequence) {
      onSelectDroppingId('');
    }
    setExpandedStopId(null);
  };

  const handleChooseDropping = (stopId: string) => {
    onSelectDroppingId(stopId);
    setExpandedStopId(null);
  };

  const renderRouteTimeline = () => {
    if (isLoadingRoute) {
      return (
        <div className="space-y-4 pt-2 animate-pulse" aria-busy="true">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="flex items-center gap-3.5">
              <div className="w-3.5 h-3.5 rounded-full bg-[#EAE8E4]" />
              <div className="flex-1 space-y-1.5">
                <div className="h-4 w-48 rounded bg-[#EAE8E4]" />
                <div className="h-3 w-32 rounded bg-[#F5F3EF]" />
              </div>
            </div>
          ))}
        </div>
      );
    }

    return (
      <ol className="pt-1" aria-label="Full route stops">
        {allStops.map((stop, idx) => {
          const isSelectedBoarding = stop.stopId === activeBoarding.stopId;
          const isSelectedDropping = stop.stopId === activeDropping.stopId;
          const isInsideJourney =
            stop.stopSequence > activeBoarding.stopSequence &&
            stop.stopSequence < activeDropping.stopSequence;

          const canPickAsBoarding =
            !isSelectedBoarding &&
            stop.pickupAllowed &&
            (maxDropSequence === 0 || stop.stopSequence < maxDropSequence);
          const canPickAsDropping =
            !isSelectedDropping &&
            stop.dropoffAllowed &&
            stop.stopSequence > activeBoarding.stopSequence;
          const isInteractiveStop = canPickAsBoarding || canPickAsDropping;
          const isExpanded = isInteractiveStop && expandedStopId === stop.stopId;

          const isFirst = idx === 0;
          const isLast = idx === allStops.length - 1;

          const lineAboveActive =
            !isFirst &&
            stop.stopSequence > activeBoarding.stopSequence &&
            stop.stopSequence <= activeDropping.stopSequence;
          const lineBelowActive =
            !isLast &&
            stop.stopSequence >= activeBoarding.stopSequence &&
            stop.stopSequence < activeDropping.stopSequence;

          const endpointTime = isFirst
            ? ticket.departureTime
            : isLast
            ? arrivalTimeLabel
            : null;

          const stopSecondary = [stop.locality, stop.district].filter(Boolean).join(', ');

          return (
            <li
              key={`${stop.stopSequence}-${stop.stopId}`}
              className="relative flex items-stretch gap-3.5"
            >
              {/* Left Continuous Brand Track & Markers */}
              <div className="w-5 flex flex-col items-center shrink-0" aria-hidden="true">
                <div className="h-3.5 w-full flex justify-center">
                  {!isFirst && (
                    <span
                      className={`w-[2px] h-full transition-colors duration-200 ${
                        lineAboveActive
                          ? 'bg-gradient-to-b from-[#16834A] via-[#0B2341] to-[#FC7728]'
                          : 'bg-[#E2E5E9]'
                      }`}
                    />
                  )}
                </div>

                <div className="h-4 flex items-center justify-center shrink-0 z-10">
                  {isSelectedBoarding ? (
                    <span className="w-3 h-3 rounded-full bg-[#16834A] ring-4 ring-[#E3F6EC] shadow-2xs" />
                  ) : isSelectedDropping ? (
                    <span className="w-3 h-3 rounded-[3px] bg-[#FC7728] ring-4 ring-[#FFF4E5] shadow-2xs" />
                  ) : (
                    <span
                      className={`w-2 h-2 rounded-full transition-colors duration-200 ${
                        isInsideJourney ? 'bg-[#0B2341]' : 'bg-[#CBD5E1]'
                      }`}
                    />
                  )}
                </div>

                <div className="flex-1 w-full flex justify-center min-h-[14px]">
                  {!isLast && (
                    <span
                      className={`w-[2px] h-full transition-colors duration-200 ${
                        lineBelowActive
                          ? 'bg-gradient-to-b from-[#16834A] via-[#0B2341] to-[#FC7728]'
                          : 'bg-[#E2E5E9]'
                      }`}
                    />
                  )}
                </div>
              </div>

              {/* Stop Content (Subtle Endpoint Wash + Smooth CSS Accordion Expansion on Click) */}
              <div
                className={`flex-1 min-w-0 py-2 px-3 -mx-1 my-0.5 rounded-2xl transition-all duration-200 ease-out ${
                  isSelectedBoarding
                    ? 'bg-[#ECFDF5]/80'
                    : isSelectedDropping
                    ? 'bg-[#FFF5EC]/90'
                    : isExpanded
                    ? 'bg-white/95 shadow-xs'
                    : isInteractiveStop
                    ? 'hover:bg-white/65'
                    : ''
                }`}
              >
                {isInteractiveStop ? (
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() =>
                      setExpandedStopId((prev) => (prev === stop.stopId ? null : stop.stopId))
                    }
                    className="w-full text-left flex items-center justify-between gap-3 group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FC7728] rounded"
                  >
                    <span
                      className={`text-[15px] leading-snug transition-colors duration-150 ${
                        isInsideJourney || isExpanded
                          ? 'font-bold text-[#0B2341]'
                          : 'font-medium text-[#44474E] group-hover:text-[#0B2341]'
                      }`}
                    >
                      {stop.stopName}
                    </span>

                    <div className="flex items-center gap-2 shrink-0">
                      {endpointTime && (
                        <span className="text-[12px] font-semibold text-[#44474E] tabular-nums">
                          {endpointTime}
                        </span>
                      )}
                      <ChevronDown
                        className={`w-3.5 h-3.5 text-[#64748B] group-hover:text-[#FC7728] transition-transform duration-200 ${
                          isExpanded ? 'rotate-180 text-[#FC7728]' : ''
                        }`}
                        aria-hidden="true"
                      />
                    </div>
                  </button>
                ) : (
                  <div className="flex items-baseline justify-between gap-3">
                    <span
                      className={`text-[15px] sm:text-[16px] leading-snug ${
                        isSelectedBoarding || isSelectedDropping
                          ? 'font-bold text-[#0B2341]'
                          : isInsideJourney
                          ? 'font-semibold text-[#0B2341]'
                          : 'font-medium text-[#64748B]'
                      }`}
                    >
                      {stop.stopName}
                    </span>

                    {endpointTime && (
                      <span
                        className={`text-[12px] tabular-nums shrink-0 ${
                          isSelectedBoarding || isSelectedDropping
                            ? 'font-bold text-[#0B2341]'
                            : 'font-medium text-[#64748B]'
                        }`}
                      >
                        {endpointTime}
                      </span>
                    )}
                  </div>
                )}

                {/* Concise Selected Endpoint Context */}
                {(isSelectedBoarding || isSelectedDropping) && (
                  <div className="mt-0.5 space-y-0.5">
                    {stopSecondary && (
                      <p className="text-[13px] font-normal text-[#44474E] leading-snug">
                        {stopSecondary}
                      </p>
                    )}
                    <p
                      className={`text-[12px] font-bold ${
                        isSelectedBoarding ? 'text-[#00522C]' : 'text-[#A04100]'
                      }`}
                    >
                      {isSelectedBoarding ? 'Board here' : 'Get off here'}
                    </p>
                  </div>
                )}

                {/* Smooth Height-Interpolating Expand Reveal on Click */}
                {isInteractiveStop && (
                  <div
                    className={`grid transition-[grid-template-rows,opacity] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                      isExpanded ? 'grid-rows-[1fr] opacity-100 mt-1.5' : 'grid-rows-[0fr] opacity-0'
                    }`}
                  >
                    <div className="overflow-hidden">
                      <div className="space-y-2 pb-0.5">
                        {stopSecondary && (
                          <p className="text-[13px] font-normal text-[#44474E] leading-snug">
                            {stopSecondary}
                          </p>
                        )}
                        <div className="flex flex-wrap items-center gap-2">
                          {canPickAsBoarding && (
                            <button
                              type="button"
                              tabIndex={isExpanded ? 0 : -1}
                              onClick={() =>
                                handleChooseBoarding({
                                  stopId: stop.stopId,
                                  stopSequence: stop.stopSequence,
                                  stopName: stop.stopName,
                                  locality: stop.locality,
                                  district: stop.district,
                                  badgeText: 'Board here',
                                })
                              }
                              className="px-3.5 py-1.5 rounded-full bg-[#16834A] hover:bg-[#11693B] text-white text-[12px] font-bold transition-colors duration-150 cursor-pointer shadow-2xs"
                            >
                              Board here
                            </button>
                          )}
                          {canPickAsDropping && (
                            <button
                              type="button"
                              tabIndex={isExpanded ? 0 : -1}
                              onClick={() => handleChooseDropping(stop.stopId)}
                              className="px-3.5 py-1.5 rounded-full bg-[#FC7728] hover:bg-[#E6651D] text-white text-[12px] font-bold transition-colors duration-150 cursor-pointer shadow-2xs"
                            >
                              Get off here
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    );
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      {/* FULL-MODAL FROSTED 12-COLUMN BODY */}
      <div
        data-modal-scroll-body="true"
        className="flex-1 min-h-0 overflow-y-auto p-5 sm:p-6 lg:px-7 lg:py-6"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start">
          {/* LEFT COLUMN (5 of 12 cols): Vector Art Slot + Trip Info + Connected Selectors */}
          <section
            aria-labelledby="choose-stops-heading"
            className="lg:col-span-5 flex flex-col space-y-4"
          >
            {/* Top-Left West Bengal Vector Illustration Showcase */}
            <div
              id="stops-vector-illustration-slot"
              data-slot="vector-illustration"
              className="relative w-full aspect-[1024/362] rounded-3xl border border-white/90 shadow-[0_10px_28px_rgba(11,35,65,0.08)] overflow-hidden bg-[#FFF8F1]"
            >
              <img
                src={illustrationSrc}
                alt="One Go Bus Bengal corridor vector illustration"
                width={1024}
                height={362}
                decoding="async"
                fetchPriority="high"
                className="w-full h-full object-cover object-center select-none pointer-events-none"
                draggable={false}
              />

              {/* Compact route endpoint pill tucked into the bottom-left cream area */}
              <div className="absolute bottom-2.5 left-3 right-3 flex items-center pointer-events-none">
                <span className="max-w-[78%] px-3 py-1 rounded-full bg-white/90 backdrop-blur-md border border-[#EAE8E4] text-[11px] font-bold text-[#0B2341] shadow-2xs truncate">
                  {activeBoarding.stopName} → {activeDropping.stopName}
                </span>
              </div>
            </div>

            {/* Frosted Stop Selection Card */}
            <div className="rounded-3xl bg-white/75 backdrop-blur-md p-5 sm:p-6 border border-white/90 shadow-[0_12px_36px_rgba(11,35,65,0.06)] space-y-4">
              <div>
                <div className="flex items-start justify-between gap-3">
                  <h2
                    id="choose-stops-heading"
                    className="text-[22px] sm:text-[24px] font-black text-[#0B2341] tracking-tight leading-tight"
                  >
                    Choose your stops
                  </h2>
                  <button
                    type="button"
                    onClick={onBackToSeats}
                    className="text-[13px] font-bold text-[#A04100] hover:text-[#0B2341] hover:underline underline-offset-4 transition-colors duration-150 cursor-pointer shrink-0 pt-1"
                  >
                    Change seats
                  </button>
                </div>

                {/* Minimal Trip Metadata */}
                <div className="mt-1.5 space-y-0.5 text-[13px] text-[#44474E]">
                  <p className="font-bold text-[#0B2341]">
                    {ticket.operator} · {ticket.coachTypeLabel}
                  </p>
                  <p className="leading-snug">
                    {journeyDateDisplay} · {seatSummary}
                    {tripTimingSummary ? ` · ${tripTimingSummary}` : ''}
                  </p>
                </div>
              </div>

              {/* Connected Boarding & Drop-off Fields */}
              {isLoadingRoute ? (
                <div
                  className="rounded-2xl border border-[#EAE8E4] bg-white/80 divide-y divide-[#EAE8E4] animate-pulse"
                  aria-busy="true"
                >
                  <div className="p-4 space-y-2">
                    <div className="h-3 w-28 rounded bg-[#EAE8E4]" />
                    <div className="h-5 w-48 rounded bg-[#EAE8E4]" />
                  </div>
                  <div className="p-4 space-y-2">
                    <div className="h-3 w-28 rounded bg-[#EAE8E4]" />
                    <div className="h-5 w-48 rounded bg-[#EAE8E4]" />
                  </div>
                </div>
              ) : routeError ? (
                <div className="rounded-2xl border border-[#BA1A1A]/20 bg-[#FFF8F6] p-4 space-y-2.5 text-[13px]">
                  <p className="font-semibold text-[#BA1A1A]">{routeError}</p>
                  <button
                    type="button"
                    onClick={onRetryLoadRoute}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0B2341] text-white text-[13px] font-bold cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Retry loading stops</span>
                  </button>
                </div>
              ) : (
                <div className="rounded-2xl border border-[#EAE8E4] bg-white/90 shadow-2xs">
                  <StopPointDropdown
                    id="boarding-point-selector"
                    label="BOARDING POINT"
                    accent="pickup"
                    rowPosition="top"
                    options={boardingOptions}
                    selectedStopId={activeBoarding.stopId}
                    scheduledTime={boardingScheduledTime}
                    onSelect={handleChooseBoarding}
                  />

                  <StopPointDropdown
                    id="dropping-point-selector"
                    label="DROP-OFF POINT"
                    accent="dropoff"
                    rowPosition="bottom"
                    options={droppingOptions}
                    selectedStopId={activeDropping.stopId}
                    scheduledTime={droppingScheduledTime}
                    onSelect={(opt) => handleChooseDropping(opt.stopId)}
                  />
                </div>
              )}

              {/* Mobile Expandable Route Accordion (< lg) */}
              <div className="lg:hidden">
                <button
                  type="button"
                  aria-expanded={mobileRouteOpen}
                  onClick={() => setMobileRouteOpen((prev) => !prev)}
                  className="w-full px-4 py-3 rounded-2xl border border-[#EAE8E4] bg-[#FBF9F5] hover:bg-[#FFF5EC]/65 flex items-center justify-between text-[14px] font-bold text-[#0B2341] transition-colors duration-150 cursor-pointer"
                >
                  <span>
                    View route · {allStops.length} {allStops.length === 1 ? 'stop' : 'stops'}
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-[#A04100] transition-transform duration-200 ${
                      mobileRouteOpen ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>

                {mobileRouteOpen && (
                  <div className="mt-2 rounded-2xl border border-[#EAE8E4] bg-white/85 p-3.5 animate-dropdown-in">
                    {renderRouteTimeline()}
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* RIGHT COLUMN (7 of 12 cols, Desktop): Full Route Interactive Timeline */}
          <section
            aria-labelledby="full-route-heading"
            className="hidden lg:flex lg:col-span-7 lg:flex-col"
          >
            <div className="rounded-3xl bg-white/75 backdrop-blur-md p-6 border border-white/90 shadow-[0_12px_36px_rgba(11,35,65,0.06)] flex flex-col">
              <div className="flex items-center justify-between gap-3 pb-3 mb-2 border-b border-[#EAE8E4]/80">
                <h3
                  id="full-route-heading"
                  className="text-[18px] font-extrabold text-[#0B2341] tracking-tight"
                >
                  Full route
                </h3>
                <span className="px-3 py-1 rounded-full bg-[#FFF0E6] border border-[#FC7728]/30 text-[12px] font-bold text-[#A04100] tabular-nums">
                  {allStops.length} {allStops.length === 1 ? 'stop' : 'stops'}
                </span>
              </div>

              <div className="max-h-[540px] overflow-y-auto pr-1">{renderRouteTimeline()}</div>
            </div>
          </section>
        </div>
      </div>

      {/* PERSISTENT FROSTED BOTTOM ACTION BAR */}
      <footer className="border-t border-white/75 bg-white/70 backdrop-blur-md px-5 sm:px-7 py-3.5 sm:py-4 pb-[max(0.875rem,env(safe-area-inset-bottom))] flex items-center justify-between gap-4 shrink-0">
        <div className="min-w-0">
          <span className="block text-[11px] font-bold uppercase tracking-wider text-[#44474E]">
            Total fare
          </span>
          <div className="flex items-baseline gap-2 flex-wrap">
            <span className="text-[22px] sm:text-[28px] font-black text-[#0B2341] tracking-tight tabular-nums leading-tight">
              ₹{totalFare.toLocaleString('en-IN')}
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] sm:text-[12px] font-semibold text-[#059669] whitespace-nowrap">
              <Check className="w-3.5 h-3.5 shrink-0" strokeWidth={3} aria-hidden="true" />
              <span>Taxes included</span>
            </span>
          </div>
        </div>

        <button
          type="button"
          disabled={isLoadingRoute || Boolean(routeError)}
          onClick={() =>
            onConfirmStops({
              boarding: activeBoarding,
              dropping: activeDropping,
            })
          }
          className="h-[46px] sm:h-[52px] px-5 sm:px-8 rounded-full bg-[#FC7728] hover:bg-[#E6651D] active:scale-[0.985] disabled:bg-slate-200 disabled:text-slate-400 text-white font-bold text-[14px] sm:text-[15px] inline-flex items-center justify-center gap-2 shadow-lg shadow-[#FC7728]/25 hover:shadow-xl hover:shadow-[#FC7728]/30 transition-all duration-200 cursor-pointer disabled:cursor-not-allowed disabled:shadow-none shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341] focus-visible:ring-offset-2"
        >
          <span>Continue to passengers</span>
          <ArrowRight className="w-4.5 h-4.5" strokeWidth={2.5} />
        </button>
      </footer>
    </div>
  );
};
