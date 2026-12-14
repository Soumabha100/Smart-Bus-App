import { useState, useEffect, useMemo, useCallback, useRef, type FC } from 'react';
import {
  CalendarDays,
  Clock3,
  Armchair,
  BedSingle,
  IndianRupee,
  ArrowRight,
  X,
  Tag,
  ChevronRight,
  Check,
} from 'lucide-react';
import { fetchCatalogRouteDetail, type BusRouteDetail } from '../../api/catalogApi';
import type { BusTicket } from './types';
import { BusSeat, type SeatStatus } from '../../components/ui/BusSeat';
import { CheckoutStepper } from '../booking/CheckoutStepper';
import { DestinationStopsStep } from './DestinationStopsStep';
import type { StopPointOption } from './StopPointDropdown';
import onegoLuxuryCoachImg from '../../assets/onego-luxury-coach.png';
import howrahBridgeImg from '../../assets/howrah-bridge-sunrise.jpg';

export interface SelectedSeatInfo {
  id: string;
  deck: 'lower' | 'upper';
  price: number;
  type: string;
}

interface SeatSelectionModalProps {
  isOpen: boolean;
  ticket: BusTicket;
  origin: string;
  destination: string;
  journeyDateDisplay?: string;
  initialStep?: 'seats' | 'destination';
  initialSelectedSeatIds?: string[];
  initialBoardingStopId?: string;
  initialDroppingStopId?: string;
  onClose: () => void;
  onConfirmBooking: (
    ticket: BusTicket,
    selectedSeats: SelectedSeatInfo[],
    stops?: { boarding: StopPointOption; dropping: StopPointOption }
  ) => void;
}

interface SeatLayoutItem {
  id: string;
  defaultStatus: SeatStatus;
}

interface RowLayout {
  rowNum: number;
  left1: SeatLayoutItem;
  left2: SeatLayoutItem;
  right1: SeatLayoutItem;
  right2: SeatLayoutItem;
}

const ROWS_PER_DECK = 9;
const SEATS_PER_ROW = 4;
const DECK_CAPACITY = ROWS_PER_DECK * SEATS_PER_ROW;
const WOMEN_SLOT_INDICES = new Set([3, 6, 17, 18, 34]);
// Spread available seats naturally across window, middle, and front/mid rows
const AVAILABILITY_PRIORITY_ORDER = [
  0, 3, 4, 7, 8, 11, 12, 15, 16, 19, 20, 23, 24, 27, 28, 31, 32, 35,
  1, 2, 5, 6, 9, 10, 13, 14, 17, 18, 21, 22, 25, 26, 29, 30, 33, 34,
];

function hashSeed(input: string): number {
  let h = 0;
  for (let i = 0; i < input.length; i += 1) {
    h = (h * 31 + input.charCodeAt(i)) >>> 0;
  }
  return h;
}

function buildDeckRows(
  prefix: 'L' | 'U',
  targetAvailableCount: number,
  seedKey: string,
  preservedSeatIds: Set<string>
): { rows: RowLayout[]; availableCount: number } {
  const clampedTarget = Math.min(DECK_CAPACITY, Math.max(0, targetAvailableCount));
  const ids = Array.from({ length: DECK_CAPACITY }, (_, i) => `${prefix}${i + 1}`);
  const availableIndices = new Set<number>();

  // Guarantee any previously selected seats remain selectable
  ids.forEach((id, idx) => {
    if (preservedSeatIds.has(id)) {
      availableIndices.add(idx);
    }
  });

  const offset = hashSeed(`${seedKey}:${prefix}`) % AVAILABILITY_PRIORITY_ORDER.length;
  for (let step = 0; step < AVAILABILITY_PRIORITY_ORDER.length; step += 1) {
    if (availableIndices.size >= clampedTarget) break;
    const slotIdx =
      AVAILABILITY_PRIORITY_ORDER[(step + offset) % AVAILABILITY_PRIORITY_ORDER.length];
    availableIndices.add(slotIdx);
  }

  const items: SeatLayoutItem[] = ids.map((id, idx) => {
    if (!availableIndices.has(idx)) {
      return { id, defaultStatus: 'booked' };
    }
    return {
      id,
      defaultStatus: WOMEN_SLOT_INDICES.has(idx) ? 'women' : 'available',
    };
  });

  const rows: RowLayout[] = [];
  for (let r = 0; r < ROWS_PER_DECK; r += 1) {
    const start = r * SEATS_PER_ROW;
    rows.push({
      rowNum: r + 1,
      left1: items[start],
      left2: items[start + 1],
      right1: items[start + 2],
      right2: items[start + 3],
    });
  }

  return { rows, availableCount: availableIndices.size };
}

/**
 * Authentic 3-Spoke Bus Driver Steering Wheel SVG Icon.
 * Consistent automotive stroke matching the Lucide icon family.
 */
const DriverSteeringWheelIcon: FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.75"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <circle cx="12" cy="12" r="9" />
    <circle cx="12" cy="12" r="2.5" />
    <line x1="3" y1="12" x2="9.5" y2="12" />
    <line x1="14.5" y1="12" x2="21" y2="12" />
    <line x1="12" y1="14.5" x2="12" y2="21" />
  </svg>
);

export const SeatSelectionModal: FC<SeatSelectionModalProps> = ({
  isOpen,
  ticket,
  origin,
  destination,
  journeyDateDisplay,
  initialStep = 'seats',
  initialSelectedSeatIds = [],
  initialBoardingStopId = '',
  initialDroppingStopId = '',
  onClose,
  onConfirmBooking,
}) => {
  const modalBodyRef = useRef<HTMLDivElement>(null);
  const [activeStep, setActiveStep] = useState<'seats' | 'destination'>(initialStep);

  // Selected boarding & dropping stops (persisted across Step 1 <-> Step 2 transitions)
  const [selectedBoardingId, setSelectedBoardingId] = useState<string>(initialBoardingStopId);
  const [selectedDroppingId, setSelectedDroppingId] = useState<string>(initialDroppingStopId);

  // Prefetched dynamic PostgreSQL route detail & ordered stops
  const [routeDetail, setRouteDetail] = useState<BusRouteDetail | null>(null);
  const [isLoadingRoute, setIsLoadingRoute] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [reloadRouteNonce, setReloadRouteNonce] = useState(0);

  const isSleeperBus =
    ticket.coachTypeId === 'ac-sleeper' ||
    ticket.coachTypeId === 'non-ac-sleeper' ||
    (!ticket.coachTypeId && (ticket.busType?.toLowerCase().includes('sleeper') ?? false));

  // Deck Switcher: Lower Deck vs Upper Deck (only shown for sleeper coaches)
  const [activeDeck, setActiveDeck] = useState<'lower' | 'upper'>(() =>
    isSleeperBus && initialSelectedSeatIds.some((id) => id.startsWith('U')) ? 'upper' : 'lower'
  );

  // Closing animation state for buttery smooth ease-out exit
  const [isClosing, setIsClosing] = useState(false);

  // Live fare synchronized directly from the selected search result card (ticket.price)
  const unitPrice = ticket.price;
  const unitOriginalPrice =
    ticket.originalPrice && ticket.originalPrice > unitPrice ? ticket.originalPrice : null;

  // Selected Seats State (starts empty unless editing an existing selection)
  const [selectedSeatIds, setSelectedSeatIds] = useState<string[]>(initialSelectedSeatIds);

  // Background-fetch route stops as soon as modal opens so switching to Destination is instant
  useEffect(() => {
    if (!isOpen || !ticket.routeId) return;
    const controller = new AbortController();
    Promise.resolve().then(() => {
      if (controller.signal.aborted) return;
      setIsLoadingRoute(true);
      setRouteError(null);
    });

    fetchCatalogRouteDetail(ticket.routeId, controller.signal, Boolean(ticket.isReverseDirection))
      .then((res) => {
        if (!controller.signal.aborted) {
          setRouteDetail(res);
        }
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted && (err as { name?: string })?.name !== 'AbortError') {
          setRouteError(
            err instanceof Error ? err.message : 'Unable to load route stops from server.'
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoadingRoute(false);
        }
      });

    return () => controller.abort();
  }, [isOpen, ticket.routeId, ticket.isReverseDirection, reloadRouteNonce]);

  const switchStep = useCallback((nextStep: 'seats' | 'destination') => {
    setActiveStep(nextStep);
    modalBodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  // Purely derived selected seats array with dynamic price and type
  const selectedSeats: SelectedSeatInfo[] = useMemo(() => {
    return selectedSeatIds.map((id) => {
      const isUpper = id.startsWith('U');
      return {
        id,
        deck: isUpper ? 'upper' : 'lower',
        price: unitPrice,
        type: isUpper
          ? 'Upper Berth'
          : isSleeperBus
          ? 'Lower Berth'
          : 'Executive Seater',
      };
    });
  }, [selectedSeatIds, unitPrice, isSleeperBus]);

  // Trigger smooth closing transition before unmounting
  const handleClose = useCallback(() => {
    if (isClosing) return;
    setIsClosing(true);
    setTimeout(() => {
      onClose();
      setIsClosing(false);
    }, 200);
  }, [isClosing, onClose]);

  // Escape key listener with smooth closing animation
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, handleClose]);

  // Lock body scroll when modal is open to completely prevent background page scrolling
  useEffect(() => {
    if (!isOpen) return;
    const originalOverflow = document.body.style.overflow;
    const originalPaddingRight = document.body.style.paddingRight;
    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;

    document.body.style.overflow = 'hidden';
    if (scrollbarWidth > 0) {
      document.body.style.paddingRight = `${scrollbarWidth}px`;
    }

    return () => {
      document.body.style.overflow = originalOverflow;
      document.body.style.paddingRight = originalPaddingRight;
    };
  }, [isOpen]);

  const preservedSeatSet = useMemo(
    () => new Set(initialSelectedSeatIds),
    [initialSelectedSeatIds]
  );

  // Build deck availability aligned accurately with ticket.seatsLeft from inventory
  const { lowerDeck, upperDeck } = useMemo(() => {
    const totalLeft = Math.max(0, ticket.seatsLeft);
    if (!isSleeperBus) {
      return {
        lowerDeck: buildDeckRows('L', totalLeft, ticket.id, preservedSeatSet),
        upperDeck: { rows: [] as RowLayout[], availableCount: 0 },
      };
    }

    const totalCapacity = DECK_CAPACITY * 2;
    const clampedTotal = Math.min(totalCapacity, totalLeft);
    const lowerTarget = Math.min(DECK_CAPACITY, Math.ceil(clampedTotal / 2));
    const upperTarget = Math.min(DECK_CAPACITY, clampedTotal - lowerTarget);

    return {
      lowerDeck: buildDeckRows('L', lowerTarget, ticket.id, preservedSeatSet),
      upperDeck: buildDeckRows('U', upperTarget, ticket.id, preservedSeatSet),
    };
  }, [ticket.id, ticket.seatsLeft, isSleeperBus, preservedSeatSet]);

  const activeRows =
    activeDeck === 'upper' && isSleeperBus ? upperDeck.rows : lowerDeck.rows;

  // Toggle seat selection
  const handleSeatToggle = (seatId: string, isBlocked?: boolean) => {
    if (isBlocked) return;
    setSelectedSeatIds((prev) => {
      if (prev.includes(seatId)) {
        return prev.filter((id) => id !== seatId);
      }
      if (prev.length >= 6) {
        alert('Maximum 6 seats per booking.');
        return prev;
      }
      return [...prev, seatId];
    });
  };

  // Compute dynamic total price from live ticket fare
  const totalFare = useMemo(() => {
    return selectedSeats.reduce((acc, curr) => acc + curr.price, 0);
  }, [selectedSeats]);

  const originalTotalFare = useMemo(() => {
    if (!unitOriginalPrice || selectedSeats.length === 0) return 0;
    return unitOriginalPrice * selectedSeats.length;
  }, [unitOriginalPrice, selectedSeats.length]);

  const totalSavings = useMemo(() => {
    return Math.max(0, originalTotalFare - totalFare);
  }, [originalTotalFare, totalFare]);

  const unitSavings = unitOriginalPrice ? unitOriginalPrice - unitPrice : 0;

  // Selected seats display text
  const selectedSeatsDisplay = useMemo(() => {
    if (selectedSeats.length === 0) return 'Select seats';
    return selectedSeats.map((s) => s.id).join(', ');
  }, [selectedSeats]);

  const isStopsStep = activeStep === 'destination';

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={isStopsStep ? 'choose-stops-heading' : 'seat-booking-modal-title'}
      className={`fixed inset-0 z-50 flex items-center justify-center p-0 sm:p-5 md:p-6 bg-[#000D21]/50 backdrop-blur-md overflow-y-auto ${
        isClosing ? 'animate-modal-backdrop-out' : 'animate-modal-backdrop-in'
      }`}
    >
      {/* Click-away backdrop trigger with smooth closing */}
      <div
        className="fixed inset-0 -z-10"
        onClick={handleClose}
        aria-hidden="true"
      />

      {/* Full-Scale Frosted Modal Window Shared Seamlessly Across Step 1 (Seats) & Step 2 (Stops) */}
      <div
        className={`relative w-full max-w-[1360px] h-[100dvh] sm:h-auto sm:max-h-[92vh] rounded-none sm:rounded-[30px] border-0 sm:border sm:border-white/80 shadow-[0_24px_70px_rgba(11,35,65,0.16)] flex flex-col overflow-hidden text-[#000D21] select-none ${
          isClosing ? 'animate-modal-scale-out' : 'animate-modal-scale-in'
        }`}
        style={{
          background:
            'linear-gradient(135deg, rgba(255, 248, 241, 0.94) 0%, rgba(255, 242, 235, 0.86) 45%, rgba(254, 246, 242, 0.92) 100%)',
          backdropFilter: 'blur(28px) saturate(160%)',
          WebkitBackdropFilter: 'blur(28px) saturate(160%)',
        }}
      >
        {/* Overall Modal Ambient Howrah Bridge Warm Tint Layer */}
        <div className="absolute inset-0 pointer-events-none select-none overflow-hidden -z-10">
          <img
            src={howrahBridgeImg}
            alt=""
            aria-hidden="true"
            className="w-full h-full object-cover object-top scale-110"
            style={{
              filter: 'blur(16px)',
              opacity: 0.14,
            }}
          />
        </div>

        {/* Soft atmospheric diffused ambient colour glow regions */}
        <div
          className="absolute -top-24 -left-24 w-96 h-96 rounded-full bg-[#DDF6DD]/30 blur-3xl pointer-events-none -z-10"
          aria-hidden="true"
        />
        <div
          className="absolute top-1/3 left-1/3 w-96 h-96 rounded-full bg-[#FFF8F1]/40 blur-3xl pointer-events-none -z-10"
          aria-hidden="true"
        />
        <div
          className="absolute -bottom-24 -right-24 w-96 h-96 rounded-full bg-[#FFDAD2]/35 blur-3xl pointer-events-none -z-10"
          aria-hidden="true"
        />

        {/* UNIFIED FROSTED HEADER ACROSS STEP 1 & STEP 2 */}
        <header className="px-4 sm:px-6 py-3 flex flex-col lg:grid lg:grid-cols-[1fr_auto_1fr] lg:items-center gap-2.5 border-b border-white/60 bg-white/55 backdrop-blur-md shrink-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              {/* One Go Bus Brand Identity */}
              <div className="flex items-center gap-2 shrink-0">
                <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl bg-gradient-to-tr from-[#0B2341] to-[#1E3A5F] flex items-center justify-center text-white shadow-xs shrink-0">
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="w-4 h-4 sm:w-5 sm:h-5 text-[#FC7728]"
                    aria-hidden="true"
                  >
                    <path d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6z" />
                    <path d="M4 11h16" />
                    <circle cx="8.5" cy="18.5" r="1.5" />
                    <circle cx="15.5" cy="18.5" r="1.5" />
                  </svg>
                </div>
                <span className="text-base sm:text-xl font-black tracking-tight text-[#0B2341] whitespace-nowrap">
                  One Go <span className="text-[#FC7728]">Bus</span>
                </span>
              </div>

              <span className="text-slate-300 select-none text-base sm:text-lg font-light shrink-0">|</span>

              {/* Concise Step Pill */}
              <span
                id="seat-booking-modal-title"
                className="px-2.5 sm:px-3 py-0.5 sm:py-1 rounded-full bg-white/80 border border-[#EAE8E4] text-[11px] sm:text-xs font-semibold text-[#0B2341] shadow-2xs whitespace-nowrap"
              >
                {isStopsStep ? 'Choose your stops' : 'Choose your seats'}
              </span>
            </div>

            {/* Mobile/Tablet Close Button */}
            <button
              type="button"
              onClick={handleClose}
              aria-label="Close booking modal"
              className="lg:hidden group/close relative w-9 h-9 rounded-full bg-white/80 hover:bg-rose-500 text-slate-500 hover:text-white border border-white/90 hover:border-rose-500 shadow-xs flex items-center justify-center transition-all duration-200 cursor-pointer shrink-0"
            >
              <X
                className="w-4 h-4 transition-transform duration-200 group-hover/close:rotate-90"
                strokeWidth={2.5}
              />
            </button>
          </div>

          {/* Centered State-Driven Stepper inside Modal Header */}
          <div className="flex justify-center pt-1 lg:pt-0 border-t border-[#EAE8E4]/70 lg:border-t-0">
            <CheckoutStepper
              variant="inline"
              currentStep={activeStep}
              completedSteps={isStopsStep ? ['seats'] : []}
              clickableSteps={isStopsStep ? ['seats'] : []}
              onStepSelect={(step) => {
                if (step === 'seats' && isStopsStep) {
                  switchStep('seats');
                }
              }}
            />
          </div>

          {/* Desktop Far-Right Close Button */}
          <div className="hidden lg:flex items-center justify-end">
            <button
              type="button"
              onClick={handleClose}
              aria-label="Close booking modal"
              className="group/close relative w-9 h-9 rounded-full bg-white/80 hover:bg-rose-500 text-slate-500 hover:text-white border border-white/90 hover:border-rose-500 shadow-xs hover:shadow-md hover:shadow-rose-500/25 flex items-center justify-center transition-all duration-200 ease-in-out hover:scale-110 active:scale-95 cursor-pointer"
            >
              <X
                className="w-4 h-4 transition-transform duration-200 ease-in-out group-hover/close:rotate-90"
                strokeWidth={2.5}
              />
            </button>
          </div>
        </header>

        {/* STEP BODY */}
        {isStopsStep ? (
          <div key="step-destination" className="flex-1 min-h-0 flex flex-col animate-step-panel-in">
            <DestinationStopsStep
              ticket={ticket}
              selectedSeats={selectedSeats}
              originCity={origin}
              destinationCity={destination}
              journeyDateDisplay={journeyDateDisplay || 'Selected date'}
              routeDetail={routeDetail}
              isLoadingRoute={isLoadingRoute}
              routeError={routeError}
              onRetryLoadRoute={() => setReloadRouteNonce((n) => n + 1)}
              selectedBoardingId={selectedBoardingId}
              selectedDroppingId={selectedDroppingId}
              onSelectBoardingId={setSelectedBoardingId}
              onSelectDroppingId={setSelectedDroppingId}
              onBackToSeats={() => switchStep('seats')}
              onConfirmStops={(stops) => onConfirmBooking(ticket, selectedSeats, stops)}
            />
          </div>
        ) : (
          <div
            ref={modalBodyRef}
            data-modal-scroll-body="true"
            className="flex-1 p-5 sm:p-6 overflow-y-auto"
          >
            <div
              key="step-seats"
              className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start animate-step-panel-in"
            >
            {/* COLUMN 1: LEFT SIDE (Cohesive Integrated Composition: Howrah Bridge + Bus + Journey Details) */}
            <div className="lg:col-span-5 flex flex-col space-y-4">
              {/* Cohesive Atmospheric Bus & Howrah Bridge Visual Showcase */}
              <div className="relative rounded-3xl p-4 sm:p-5 flex flex-col items-center justify-end min-h-[220px] sm:min-h-[250px] overflow-hidden">
                {/* Howrah Bridge Sunrise Photo Background Layer with blur(2px) and opacity: 0.45 */}
                <div className="absolute inset-0 pointer-events-none select-none overflow-hidden">
                  <img
                    src={howrahBridgeImg}
                    alt="Howrah Bridge Kolkata"
                    className="w-full h-full object-cover object-center scale-105"
                    style={{
                      filter: 'blur(2px)',
                      opacity: 0.45,
                    }}
                  />
                  {/* Gentle warm cream gradient fade near the bottom */}
                  <div
                    className="absolute inset-0 bg-gradient-to-t from-[#FFF8F1] via-[#FFF8F1]/20 to-transparent pointer-events-none"
                    aria-hidden="true"
                  />
                </div>

                {/* Transparent Luxury Volvo Coach Bus (Prominent, ~92% width, 100% crisp & unblurred) */}
                <img
                  src={onegoLuxuryCoachImg}
                  alt="One Go Bus Luxury Coach"
                  className="relative z-10 w-[92%] max-w-[440px] object-contain drop-shadow-[0_14px_28px_rgba(11,35,65,0.20)] select-none pointer-events-none"
                  draggable={false}
                />

                {/* Gentle ground shadow beneath coach wheels */}
                <div className="relative z-10 w-[84%] h-2.5 bg-black/15 blur-sm rounded-full -mt-1 mx-auto" />
              </div>

              {/* Journey Details Glass Card (Positioned directly below bus with natural gap) */}
              <div className="rounded-2xl bg-white/60 backdrop-blur-md p-4 sm:p-5 border border-white/80 shadow-[0_8px_24px_rgba(11,35,65,0.05)] space-y-3.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  {/* Route Title with Orange Arrow */}
                  <h3 className="text-xl sm:text-2xl font-black text-[#0B2341] tracking-tight flex items-center gap-2">
                    <span>{origin || 'Kolkata'}</span>
                    <span className="text-[#FC7728] text-lg font-bold">➔</span>
                    <span>{destination || 'Siliguri'}</span>
                  </h3>

                  {/* Live Per-Seat Fare Badge synced directly from ticket.price */}
                  <span className="inline-flex items-baseline gap-1.5 px-3 py-1 rounded-full bg-[#FFF0E6] border border-[#FC7728]/30 text-[#A04100] text-xs font-extrabold tabular-nums">
                    <span>₹{unitPrice.toLocaleString('en-IN')} / seat</span>
                    {unitOriginalPrice && (
                      <span className="line-through text-slate-400 font-semibold text-[11px]">
                        ₹{unitOriginalPrice.toLocaleString('en-IN')}
                      </span>
                    )}
                  </span>
                </div>

                {/* Route Meta Row with Lucide Icons */}
                <div className="flex flex-wrap items-center gap-4 text-xs font-semibold text-slate-700">
                  <div className="flex items-center gap-1.5">
                    <CalendarDays className="w-3.5 h-3.5 text-[#FC7728]" strokeWidth={2} />
                    <span>{journeyDateDisplay || 'Selected date'}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Clock3 className="w-3.5 h-3.5 text-[#FC7728]" strokeWidth={2} />
                    <span>
                      {ticket.departureTime} – {ticket.arrivalTime} ({ticket.duration})
                    </span>
                  </div>
                </div>

                {/* Bus Features Pill Row with Armchair & Dynamic Seat Availability */}
                <div className="flex flex-wrap items-center gap-3 pt-2.5 border-t border-slate-200/60 text-xs font-medium text-slate-600">
                  <div className="flex items-center gap-1.5">
                    <Armchair className="w-3.5 h-3.5 text-slate-500" strokeWidth={1.75} />
                    <span>
                      {ticket.operator ? `${ticket.operator} • ` : ''}
                      {ticket.busType || ticket.coachTypeLabel}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-slate-300" />
                    <span className="font-semibold text-slate-700 tabular-nums">
                      {ticket.seatsLeft} {ticket.seatsLeft === 1 ? 'seat' : 'seats'} left
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* COLUMN 2: CENTER COLUMN (Deck Switcher + Bus Cabin Layout + Legend) */}
            <div className="lg:col-span-4 flex flex-col items-center space-y-3">
              {/* Top Deck Switcher & Live Availability Pill */}
              <div className="w-full flex flex-wrap items-center justify-between gap-2 px-1">
                {isSleeperBus ? (
                  <>
                    {/* Segmented Pill Deck Switcher */}
                    <div className="inline-flex p-1 rounded-full bg-white/75 backdrop-blur-md border border-white/90 shadow-xs">
                      <button
                        type="button"
                        onClick={() => setActiveDeck('lower')}
                        className={`px-4 py-1.5 rounded-full text-xs font-bold transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                          activeDeck === 'lower'
                            ? 'bg-[#FC7728] text-white shadow-xs'
                            : 'text-[#0B2341] hover:text-black font-semibold'
                        }`}
                      >
                        <Armchair className="w-3.5 h-3.5" strokeWidth={2} />
                        <span>Lower Deck</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveDeck('upper')}
                        className={`px-4 py-1.5 rounded-full text-xs font-bold transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                          activeDeck === 'upper'
                            ? 'bg-[#FC7728] text-white shadow-xs'
                            : 'text-[#0B2341] hover:text-black font-semibold'
                        }`}
                      >
                        <BedSingle className="w-3.5 h-3.5" strokeWidth={2} />
                        <span>Upper Deck</span>
                      </button>
                    </div>

                    {/* Floating Availability Pill synced with deck counts */}
                    <button
                      type="button"
                      onClick={() => setActiveDeck(activeDeck === 'lower' ? 'upper' : 'lower')}
                      className="px-2.5 py-1.5 rounded-full bg-[#ECFDF5]/90 backdrop-blur-sm border border-[#A7F3D0] text-[#065F46] text-[11px] font-semibold shadow-xs flex items-center gap-1 hover:bg-[#D1FAE5] transition-colors whitespace-nowrap cursor-pointer"
                      title="Switch Deck"
                    >
                      <BedSingle className="w-3.5 h-3.5 text-[#059669]" strokeWidth={2} />
                      <span className="tabular-nums">
                        {activeDeck === 'lower'
                          ? `Upper Deck ${upperDeck.availableCount} Available`
                          : `Lower Deck ${lowerDeck.availableCount} Available`}
                      </span>
                      <ChevronRight className="w-3 h-3 text-[#059669]" strokeWidth={2.5} />
                    </button>
                  </>
                ) : (
                  <>
                    <div className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[#FC7728] text-white text-xs font-bold shadow-xs">
                      <Armchair className="w-3.5 h-3.5" strokeWidth={2} />
                      <span>{ticket.coachTypeLabel} • Single Deck</span>
                    </div>
                    <span className="px-2.5 py-1.5 rounded-full bg-[#ECFDF5]/90 backdrop-blur-sm border border-[#A7F3D0] text-[#065F46] text-[11px] font-semibold tabular-nums">
                      {lowerDeck.availableCount} Seats Available
                    </span>
                  </>
                )}
              </div>

              {/* Vertical Bus Cabin Chassis Container */}
              <div className="w-full max-w-[340px] bg-gradient-to-b from-[#FAF8F5] via-[#F4EFE9] to-[#ECE6DF] rounded-[34px] border-2 border-[#E2DDD6] p-4 pt-3 pb-5 shadow-sm relative">
                {/* Front Bumper & Driver Steering Wheel Header */}
                <div className="flex items-center justify-between px-2 mb-3 select-none">
                  <span className="text-[10px] font-bold text-[#A04100] bg-white/80 px-2 py-0.5 rounded-full border border-[#EAE8E4] tabular-nums">
                    ₹{unitPrice.toLocaleString('en-IN')} / seat
                  </span>
                  <div className="flex items-center gap-1.5 text-slate-500">
                    <DriverSteeringWheelIcon className="w-4 h-4 text-slate-600" />
                    <span className="text-[10px] font-bold tracking-widest text-slate-600 uppercase">
                      DRIVER
                    </span>
                  </div>
                </div>

                {/* 9 Rows Floor Grid (36 Positions per deck) with Central Dashed Aisle */}
                <div className="space-y-4 pb-2 relative">
                  {/* Central Dashed Vertical Aisle Divider */}
                  <div
                    className="absolute top-0 bottom-0 left-[54%] w-px border-r border-dashed border-slate-300 pointer-events-none"
                    aria-hidden="true"
                  />

                  {activeRows.map((row) => {
                    const renderSeat = (item: SeatLayoutItem) => {
                      const isSelected = selectedSeatIds.includes(item.id);
                      const status: SeatStatus = isSelected ? 'selected' : item.defaultStatus;
                      const isBlocked =
                        item.defaultStatus === 'booked' ||
                        item.defaultStatus === 'unavailable';

                      return (
                        <BusSeat
                          key={item.id}
                          id={item.id}
                          status={status}
                          deck={activeDeck}
                          price={unitPrice}
                          showPrice={!isBlocked}
                          size="md"
                          onClick={() => handleSeatToggle(item.id, isBlocked)}
                        />
                      );
                    };

                    return (
                      <div
                        key={row.rowNum}
                        className="flex items-center justify-between gap-1 py-0.5"
                      >
                        {/* Row Number (1 to 9 on left margin) */}
                        <span className="w-4 text-[11px] font-bold text-slate-400 text-center select-none">
                          {row.rowNum}
                        </span>

                        {/* Left Side 2 Seats */}
                        <div className="flex items-center gap-2">
                          {renderSeat(row.left1)}
                          {renderSeat(row.left2)}
                        </div>

                        {/* Aisle Spacer */}
                        <div className="w-5" />

                        {/* Right Side 2 Seats */}
                        <div className="flex items-center gap-2">
                          {renderSeat(row.right1)}
                          {renderSeat(row.right2)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Bottom Horizontal Legend directly below bus chassis */}
              <div className="flex flex-wrap items-center justify-center gap-3 text-xs font-semibold text-slate-700 pt-1">
                <div className="flex items-center gap-1.5">
                  <span className="w-3.5 h-3.5 rounded-full bg-[#DDF6DD] border border-[#A8DDAA]" />
                  <span>Available</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-3.5 h-3.5 rounded-full bg-[#FC7728] border border-[#E6651D]" />
                  <span>Selected</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-3.5 h-3.5 rounded-full bg-[#E4E1E5] border border-[#C6C2C9]" />
                  <span>Booked</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-3.5 h-3.5 rounded-full bg-[#F8D1DF] border border-[#EFA9BF]" />
                  <span>Women only</span>
                </div>
              </div>
            </div>

            {/* COLUMN 3: RIGHT COLUMN (Booking Summary Card + CTA) */}
            <div className="lg:col-span-3 flex flex-col">
              <div className="rounded-3xl bg-white/60 backdrop-blur-md p-6 border border-white/80 shadow-[0_12px_36px_rgba(11,35,65,0.06)] flex flex-col justify-between space-y-4">
                {/* Your Seats Section */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                      <Armchair className="w-3.5 h-3.5 text-[#0B2341]" strokeWidth={1.75} />
                      <span>Your Seats</span>
                    </div>
                    {selectedSeats.length > 0 && (
                      <span className="text-xs font-bold text-[#FC7728]">
                        {selectedSeats.length} {selectedSeats.length === 1 ? 'Seat' : 'Seats'}
                      </span>
                    )}
                  </div>

                  <div className="text-2xl sm:text-3xl font-black text-[#0B2341] tracking-tight">
                    {selectedSeatsDisplay}
                  </div>

                  {/* Interactive Removable Seat Chips with Per-Seat Fare */}
                  {selectedSeats.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {selectedSeats.map((seat) => (
                        <button
                          key={seat.id}
                          type="button"
                          onClick={() => handleSeatToggle(seat.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#FFF0E6] border border-[#FC7728]/30 text-[#FC7728] text-xs font-bold hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 transition-all cursor-pointer group"
                          title={`Click to remove seat ${seat.id} (₹${seat.price})`}
                        >
                          <span>
                            {seat.id} • ₹{seat.price.toLocaleString('en-IN')}
                          </span>
                          <X className="w-3 h-3 group-hover:scale-110" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="border-t border-slate-200/60 my-1" />

                {/* Station Timeline: Connected Boarding ── Dropping */}
                <div className="relative pl-6 space-y-4">
                  {/* Connecting vertical dashed line */}
                  <div className="absolute left-[7px] top-2 bottom-2 w-px border-l-2 border-dashed border-slate-300 pointer-events-none" />

                  {/* Boarding Point */}
                  <div className="relative">
                    <div className="absolute -left-6 top-1 w-3.5 h-3.5 rounded-full bg-[#16834A] border-2 border-white shadow-2xs flex items-center justify-center">
                      <span className="w-1.5 h-1.5 rounded-full bg-white" />
                    </div>
                    <div className="text-xs font-semibold text-slate-500">Boarding Point</div>
                    <div className="text-[14px] font-bold text-[#0B2341] leading-snug">
                      {ticket.originStation || ticket.boardingPoint}
                    </div>
                  </div>

                  {/* Dropping Point */}
                  <div className="relative">
                    <div className="absolute -left-6 top-1 w-3.5 h-3.5 rounded-full bg-[#FC7728] border-2 border-white shadow-2xs flex items-center justify-center">
                      <span className="w-1.5 h-1.5 rounded-full bg-white" />
                    </div>
                    <div className="text-xs font-semibold text-slate-500">Dropping Point</div>
                    <div className="text-[14px] font-bold text-[#0B2341] leading-snug">
                      {ticket.destinationStation || ticket.droppingPoint}
                    </div>
                  </div>
                </div>

                <div className="border-t border-slate-200/60 my-1" />

                {/* Fare Section: Always shows live ticket fare even before seats are selected */}
                <div className="space-y-1.5 pt-0.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                      <IndianRupee className="w-3.5 h-3.5 text-slate-600" strokeWidth={2} />
                      <span>{selectedSeats.length > 0 ? 'Total Fare' : 'Seat Fare'}</span>
                    </div>
                    {selectedSeats.length > 0 && totalSavings > 0 ? (
                      <span className="px-2.5 py-0.5 rounded-full bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46] text-[10px] font-bold flex items-center gap-1 shadow-2xs">
                        <Tag className="w-3 h-3 text-[#059669]" strokeWidth={2.2} />
                        <span>Save ₹{totalSavings.toLocaleString('en-IN')}</span>
                      </span>
                    ) : selectedSeats.length === 0 && unitSavings > 0 ? (
                      <span className="px-2.5 py-0.5 rounded-full bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46] text-[10px] font-bold flex items-center gap-1 shadow-2xs">
                        <Tag className="w-3 h-3 text-[#059669]" strokeWidth={2.2} />
                        <span>Save ₹{unitSavings.toLocaleString('en-IN')} / seat</span>
                      </span>
                    ) : null}
                  </div>

                  {/* Live Fare Display */}
                  {selectedSeats.length > 0 ? (
                    <div className="flex items-baseline gap-2.5">
                      <div className="text-3xl sm:text-4xl font-black text-[#0B2341] tracking-tight tabular-nums">
                        ₹{totalFare.toLocaleString('en-IN')}
                      </div>
                      {originalTotalFare > totalFare && (
                        <span className="text-sm sm:text-base font-semibold line-through text-slate-400 tabular-nums">
                          ₹{originalTotalFare.toLocaleString('en-IN')}
                        </span>
                      )}
                    </div>
                  ) : (
                    <div className="flex items-baseline gap-2.5">
                      <div className="text-3xl sm:text-4xl font-black text-[#0B2341] tracking-tight tabular-nums">
                        ₹{unitPrice.toLocaleString('en-IN')}
                        <span className="text-xs font-semibold text-slate-500 ml-1">/ seat</span>
                      </div>
                      {unitOriginalPrice && (
                        <span className="text-sm sm:text-base font-semibold line-through text-slate-400 tabular-nums">
                          ₹{unitOriginalPrice.toLocaleString('en-IN')}
                        </span>
                      )}
                    </div>
                  )}

                  <div className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
                    <span>Including all taxes</span>
                    <span className="text-slate-300">•</span>
                    <span className="text-[#059669] font-semibold flex items-center gap-0.5">
                      <Check className="w-3 h-3" strokeWidth={3} />
                      Best price guarantee
                    </span>
                  </div>
                </div>

                {/* Continue CTA Button (Smoothly transitions in-place to Step 2 Destination) */}
                <div className="pt-2">
                  <button
                    type="button"
                    disabled={selectedSeats.length === 0}
                    onClick={() => switchStep('destination')}
                    className={`w-full h-[52px] rounded-full font-bold text-base flex items-center justify-center gap-2 shadow-lg transition-all ${
                      selectedSeats.length > 0
                        ? 'bg-[#FC7728] hover:bg-[#E6651D] active:scale-[0.98] text-white shadow-[#FC7728]/25 hover:shadow-xl hover:shadow-[#FC7728]/30 cursor-pointer'
                        : 'bg-slate-200 text-slate-400 cursor-not-allowed shadow-none'
                    }`}
                  >
                    <span>Continue</span>
                    <ArrowRight className="w-4.5 h-4.5" strokeWidth={2.5} />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
        )}
      </div>
    </div>
  );
};

export default SeatSelectionModal;
