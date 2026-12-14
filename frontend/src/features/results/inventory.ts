import type {
  BusTicket,
  CoachTypeId,
  DateFareSummary,
  FilterState,
} from './types';
import {
  addDaysIso,
  deriveDepartureSlot,
  formatDateStripTile,
  getTodayKolkataIso,
  isWithinBookingWindow,
} from './journeyDate';

export interface BackendTripResultDto {
  routeId: string;
  publicRouteNumber: string;
  direction: string;
  serviceCategory: string;
  operatorId: string;
  operatorName: string;
  serviceType: 'Government' | 'Private' | string;
  publishedBusName: string;
  coachType: string;
  isAc: boolean;
  seatType: string;
  originStopId: string;
  originStopName: string;
  originLocality: string;
  originDistrict: string;
  destinationStopId: string;
  destinationStopName: string;
  destinationLocality: string;
  destinationDistrict: string;
  viaSummary: string | null;
  firstDeparture: string;
  arrivalTime: string;
  arrivalDayOffset: number;
  typicalDurationMinutes: number;
  frequencyMinMinutes: number;
  minFareInr: number;
  fareInr: number;
  seatsLeft: number;
  verificationStatus: string;
  matchedViaSegment: boolean;
}

interface TripSearchApiResponse {
  origin: string;
  destination: string;
  date: string;
  minPriceInr: number;
  maxPriceInr: number;
  totalBuses: number;
  buses: BackendTripResultDto[];
}

interface TripFareCalendarApiItem {
  dateIso: string;
  lowestFareInr: number | null;
  busCount: number;
}

interface OperatorDefaults {
  displayName: string;
  rating: number;
  reviewsCount: number;
}

const OPERATOR_DEFAULTS: Record<string, OperatorDefaults> = {
  OP_PVT_SHYAMOLI: {
    displayName: 'Shyamoli Paribahan',
    rating: 4.6,
    reviewsCount: 1240,
  },
  OP_PVT_GREENLINE: {
    displayName: 'Greenline Travels',
    rating: 4.8,
    reviewsCount: 2410,
  },
  OP_PVT_ROYALCRUISER: {
    displayName: 'Royal Cruiser Express',
    rating: 4.4,
    reviewsCount: 850,
  },
  OP_NBSTC: {
    displayName: 'NBSTC Royal Heritage',
    rating: 4.2,
    reviewsCount: 3120,
  },
  OP_SBSTC: {
    displayName: 'SBSTC Express',
    rating: 4.3,
    reviewsCount: 1580,
  },
  OP_WBTC: {
    displayName: 'WBTC Express',
    rating: 4.5,
    reviewsCount: 1450,
  },
  OP_PVT_CITYFLO: {
    displayName: 'Cityflo AC Commuter',
    rating: 4.7,
    reviewsCount: 620,
  },
};

export function countActiveFilters(filters: FilterState, maxBound: number): number {
  let count = 0;
  if (filters.maxPrice < maxBound) count += 1;
  count += filters.coachTypeIds.length;
  count += filters.departureSlots.length;
  count += filters.boardingPoints.length;
  count += filters.droppingPoints.length;
  count += filters.amenities.length;
  count += filters.operatorIds.length;
  if (filters.mood !== 'All') count += 1;
  return count;
}

export function normalizeCityKey(city: string): string {
  const base = city.trim().toLowerCase().split('(')[0].split('/')[0].trim();
  if (base.startsWith('kolkata')) return 'kolkata';
  if (base.startsWith('siliguri')) return 'siliguri';
  if (base.startsWith('digha')) return 'digha';
  if (base.startsWith('howrah')) return 'howrah';
  if (base.startsWith('durgapur')) return 'durgapur';
  if (base.startsWith('bolpur') || base.includes('santiniketan')) return 'bolpur';
  if (base.startsWith('malda')) return 'malda';
  if (base.startsWith('haldia')) return 'haldia';
  if (base.startsWith('asansol')) return 'asansol';
  return base;
}

export function makeRouteKey(origin: string, destination: string): string {
  return `${normalizeCityKey(origin)}->${normalizeCityKey(destination)}`;
}

// Explicit confirmed empty maintenance day (+30 days ahead)
function isConfirmedEmptyDate(dateIso: string): boolean {
  return dateIso === addDaysIso(getTodayKolkataIso(), 30);
}

function resolveCoachType(dto: BackendTripResultDto): {
  coachTypeId: CoachTypeId;
  coachTypeLabel: string;
} {
  const isSleeper =
    dto.seatType.toLowerCase().includes('sleeper') ||
    dto.coachType.toLowerCase().includes('sleeper');
  if (dto.isAc && isSleeper) {
    return { coachTypeId: 'ac-sleeper', coachTypeLabel: 'AC Sleeper' };
  }
  if (dto.isAc) {
    return { coachTypeId: 'ac-seater', coachTypeLabel: 'AC Seater' };
  }
  if (isSleeper) {
    return { coachTypeId: 'non-ac-sleeper', coachTypeLabel: 'Non-AC Sleeper' };
  }
  return { coachTypeId: 'non-ac-seater', coachTypeLabel: 'Non-AC Seater' };
}

function formatDurationMinutes(minutes: number): string {
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return `${hrs}h ${String(mins).padStart(2, '0')}m`;
}

function formatHhMm(timeStr: string): string {
  return timeStr.length >= 5 ? timeStr.slice(0, 5) : timeStr;
}

function resolveMoodMatch(dto: BackendTripResultDto): BusTicket['moodMatch'] {
  const isSleeper = dto.seatType.toLowerCase().includes('sleeper');
  if (isSleeper) return 'Sleep well';
  if (dto.serviceType === 'Government') return 'Budget friendly';
  if (dto.isAc) return 'Fastest';
  return 'Scenic route';
}

function mapTripDtoToTicket(
  dto: BackendTripResultDto,
  dateIso: string,
  routeKey: string,
  rankIndex: number
): BusTicket {
  const opMeta = OPERATOR_DEFAULTS[dto.operatorId];
  // Display the actual bus service name from PostgreSQL (e.g. AC31, S-31) rather than operator fallback strings
  const displayOperator =
    dto.publishedBusName?.trim() || opMeta?.displayName || dto.operatorName;
  const rating = opMeta?.rating ?? 4.2;
  const reviewsCount = opMeta?.reviewsCount ?? 420;
  const { coachTypeId, coachTypeLabel } = resolveCoachType(dto);
  const depHhMm = formatHhMm(dto.firstDeparture);
  const arrHhMm = formatHhMm(dto.arrivalTime);
  const durationLabel = formatDurationMinutes(dto.typicalDurationMinutes);

  const isSleeper = coachTypeId.includes('sleeper');
  const defaultAmenities = [
    isSleeper ? 'Sleeper' : 'Seater',
    ...(dto.isAc ? ['AC'] : []),
    'Wi-Fi',
    'Charging',
    'Water',
    'GPS',
  ];

  const isGovt = dto.serviceType.toLowerCase() === 'government';

  const isReverseDirection = dto.direction === 'CIRCULAR_REVERSE';
  const isCircularRoute =
    isReverseDirection || dto.direction?.toUpperCase() === 'CIRCULAR';

  return {
    id: `${dto.routeId}::${dateIso}${isReverseDirection ? '::rev' : ''}`,
    routeId: dto.routeId,
    routeNumber: dto.publicRouteNumber,
    isReverseDirection,
    isCircularRoute,
    routeKey,
    operatorId: dto.operatorId,
    operator: displayOperator,
    operatorGroupId: isGovt ? 'govt-wb' : dto.operatorId,
    busType: dto.coachType,
    coachTypeId,
    coachTypeLabel,
    serviceCategory: dto.serviceCategory,
    rating,
    reviewsCount,
    departureTime: depHhMm,
    originStation: dto.originStopName,
    originDetails: `${dto.originLocality}, ${dto.originDistrict}`,
    arrivalTime: arrHhMm,
    destinationStation: dto.destinationStopName,
    destinationDetails: `${dto.destinationLocality}, ${dto.destinationDistrict}`,
    duration: durationLabel,
    onTimeRate: isGovt ? 'Govt of West Bengal' : dto.serviceCategory,
    price: dto.fareInr,
    seatsLeft: dto.seatsLeft,
    recommendedRank: rankIndex + 1,
    operatorType: isGovt ? 'government' : 'private',
    moodMatch: resolveMoodMatch(dto),
    departureSlot: deriveDepartureSlot(depHhMm),
    boardingPoint: dto.originStopName,
    droppingPoint: dto.destinationStopName,
    amenities: defaultAmenities,
    viaSummary: dto.viaSummary,
    frequencyMinMinutes: dto.frequencyMinMinutes,
    boardingInstructions: dto.viaSummary
      ? `Route ${dto.publicRouteNumber} · Via ${dto.viaSummary}`
      : `Route ${dto.publicRouteNumber} · ${dto.publishedBusName}`,
  };
}

/** Fetches live matching departures from Spring Boot + Neon PostgreSQL sorted by price ascending. */
export async function fetchDeparturesForSearch(
  params: { origin: string; destination: string; dateIso: string },
  signal?: AbortSignal
): Promise<BusTicket[]> {
  if (!isWithinBookingWindow(params.dateIso) || isConfirmedEmptyDate(params.dateIso)) {
    return [];
  }

  const query = new URLSearchParams({
    from: params.origin,
    to: params.destination,
    date: params.dateIso,
  });

  const response = await fetch(`/api/v1/catalog/trips/search?${query.toString()}`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal,
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch departures (${response.status})`);
  }

  const payload = (await response.json()) as TripSearchApiResponse;
  const routeKey = makeRouteKey(params.origin, params.destination);
  return payload.buses.map((dto, index) =>
    mapTripDtoToTicket(dto, params.dateIso, routeKey, index)
  );
}

/** Fetches dynamic 6-day starting fare strip summaries from PostgreSQL. */
export async function fetchDateFareSummaries(
  origin: string,
  destination: string,
  dates: string[],
  signal?: AbortSignal
): Promise<DateFareSummary[]> {
  if (dates.length === 0) return [];
  const startDate = dates[0];
  const query = new URLSearchParams({
    from: origin,
    to: destination,
    startDate,
    days: String(dates.length),
  });

  const response = await fetch(`/api/v1/catalog/trips/fare-calendar?${query.toString()}`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal,
  });

  if (!response.ok) {
    return buildFallbackDateSummaries(dates);
  }

  const rows = (await response.json()) as TripFareCalendarApiItem[];
  const byDate = new Map(rows.map((r) => [r.dateIso, r]));

  return dates.map((dateIso) => {
    const entry = byDate.get(dateIso);
    const closed = !isWithinBookingWindow(dateIso) || isConfirmedEmptyDate(dateIso);
    const busCount = closed ? 0 : entry?.busCount ?? 0;
    const lowestFare = closed ? null : entry?.lowestFareInr ?? null;
    const status: DateFareSummary['status'] =
      busCount === 0 || lowestFare === null ? 'empty' : 'available';

    return {
      dateIso,
      topLabel: formatDateStripTile(dateIso),
      ariaLabel:
        status === 'empty'
          ? `${formatDateStripTile(dateIso)}, No buses`
          : `${formatDateStripTile(dateIso)}, starting from ₹${lowestFare!.toLocaleString('en-IN')}`,
      lowestFare,
      status,
      departureCount: busCount,
    };
  });
}

export function buildFallbackDateSummaries(dates: string[]): DateFareSummary[] {
  return dates.map((dateIso) => ({
    dateIso,
    topLabel: formatDateStripTile(dateIso),
    ariaLabel: `${formatDateStripTile(dateIso)}`,
    lowestFare: null,
    status: 'unknown',
    departureCount: 0,
  }));
}

export const COACH_FILTER_OPTIONS: { id: CoachTypeId; label: string }[] = [
  { id: 'ac-sleeper', label: 'AC Sleeper' },
  { id: 'ac-seater', label: 'AC Seater' },
  { id: 'non-ac-sleeper', label: 'Non-AC Sleeper' },
  { id: 'non-ac-seater', label: 'Non-AC Seater' },
];
