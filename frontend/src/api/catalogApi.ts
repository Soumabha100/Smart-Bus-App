export interface CatalogStats {
  operators: number;
  stops: number;
  routes: number;
  services: number;
  routeStops: number;
}

export interface BusOperatorOption {
  operatorId: string;
  operatorName: string;
  serviceType: 'Government' | 'Private' | string;
  routeCount: number;
}

export interface CatalogLocationOption {
  id: string;
  kind: 'CITY' | 'STOP' | string;
  name: string;
  terminal: string;
  region: string;
}

export interface RouteSuggestionItem {
  routeId: string;
  publicRouteNumber: string;
  direction: string;
  directionLabel: string;
  operatorName: string;
  originStopName: string;
  destinationStopName: string;
  exactMatch: boolean;
}

export interface StopSuggestionItem {
  stopId: string;
  stopName: string;
  locality: string;
  district: string;
}

export interface CitySuggestionItem {
  cityId: string;
  cityName: string;
  district: string;
  stopCount: number;
}

export interface DistrictSuggestionItem {
  district: string;
  stopCount: number;
}

export interface CatalogSuggestionsResponse {
  routes: RouteSuggestionItem[];
  stops: StopSuggestionItem[];
  cities: CitySuggestionItem[];
  districts: DistrictSuggestionItem[];
}

export type MatchSource =
  | 'ROUTE_NUMBER'
  | 'RECORDED_STOP'
  | 'ORIGIN_ENDPOINT'
  | 'TERMINUS_ENDPOINT'
  | 'CITY_STOP'
  | 'DISTRICT_STOP'
  | 'OPERATOR'
  | 'VIA_DESCRIPTION'
  | null;

export interface CatalogRouteSummary {
  routeId: string;
  publicRouteNumber: string;
  direction: string;
  directionLabel: string;
  serviceCategory: string;
  operatorId: string | null;
  operatorName: string;
  serviceType: 'Government' | 'Private' | string;
  publishedBusName: string;
  originStopId: string;
  originStopName: string;
  originDistrict: string;
  destinationStopId: string;
  destinationStopName: string;
  destinationDistrict: string;
  viaSummary: string | null;
  coachType: string;
  isAc: boolean;
  seatType: string;
  calendarId: string | null;
  firstDeparture: string | null;
  lastDeparture: string | null;
  frequencyMinMinutes: number | null;
  typicalDurationMinutes: number | null;
  minFareInr: number | null;
  verificationStatus: string;
  listedStopCount: number;
  previewStops: string[];
  matchReason: string | null;
  matchSource: MatchSource;
  matchedStopId: string | null;
  matchedStopName: string | null;
  matchedStopRole: string | null;
  matchedStopBoardingLabel: string | null;
}

export interface PagedCatalogRoutes {
  items: CatalogRouteSummary[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
  hasNext: boolean;
  hasPrevious: boolean;
}

export interface RouteStopVisit {
  stopSequence: number;
  stopId: string;
  stopName: string;
  locality: string;
  district: string;
  latitude: number;
  longitude: number;
  pickupAllowed: boolean;
  dropoffAllowed: boolean;
  role: string;
  boardingLabel: string;
}

export interface OppositeDirectionInfo {
  routeId: string;
  publicRouteNumber: string;
  direction: string;
  directionLabel: string;
  listedStopCount: number;
}

export interface BookingHandoffInfo {
  supported: boolean;
  fromCity: string | null;
  toCity: string | null;
  label: string | null;
  note: string;
}

export interface BusRouteDetail {
  routeId: string;
  publicRouteNumber: string;
  direction: string;
  directionLabel: string;
  serviceCategory: string;
  verificationStatus: string;
  sourceId: string | null;
  operatorId: string | null;
  operatorName: string;
  serviceType: string;
  publishedBusName: string;
  coachType: string;
  isAc: boolean;
  seatType: string;
  calendarId: string | null;
  firstDeparture: string | null;
  lastDeparture: string | null;
  frequencyMinMinutes: number | null;
  typicalDurationMinutes: number | null;
  minFareInr: number | null;
  originStopId: string;
  originStopName: string;
  originLocality: string;
  originDistrict: string;
  destinationStopId: string;
  destinationStopName: string;
  destinationLocality: string;
  destinationDistrict: string;
  viaSummary: string | null;
  stopCoverageStatus: 'RECORDED' | 'PARTIAL' | string;
  listedStopCount: number;
  stops: RouteStopVisit[];
  dataQualityNotes: string[];
  reverseDirection: OppositeDirectionInfo | null;
  bookingHandoff: BookingHandoffInfo;
}

export type RouteTierFilter = '' | 'express' | 'commuter' | 'city' | 'district';

export interface FetchPagedRoutesParams {
  page: number;
  size?: number;
  q?: string;
  stopId?: string;
  cityId?: string;
  district?: string;
  operatorId?: string;
  serviceType?: '' | 'Government' | 'Private';
  tier?: RouteTierFilter;
  isAc?: boolean | null;
  routeIds?: string[];
  signal?: AbortSignal;
}

async function parseJsonResponse<T>(response: Response, fallbackMessage: string): Promise<T> {
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok || data === null) {
    if (response.status === 502 || response.status === 503 || response.status === 504) {
      throw new Error(
        `Backend server is unreachable (${response.status}). Make sure Spring Boot is running on port 8080.`
      );
    }
    const errObj = typeof data === 'object' ? (data as { message?: string; error?: string }) : null;
    throw new Error(errObj?.message || errObj?.error || `${fallbackMessage} (${response.status})`);
  }
  return data as T;
}

export async function fetchCatalogStats(signal?: AbortSignal): Promise<CatalogStats> {
  const response = await fetch('/api/v1/catalog/stats', {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal,
  });
  return parseJsonResponse<CatalogStats>(response, 'Failed to load catalog summary');
}

export async function fetchCatalogOperators(signal?: AbortSignal): Promise<BusOperatorOption[]> {
  const response = await fetch('/api/v1/catalog/operators', {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal,
  });
  return parseJsonResponse<BusOperatorOption[]>(response, 'Failed to load operators');
}

export async function fetchCatalogLocations(
  signal?: AbortSignal
): Promise<CatalogLocationOption[]> {
  const response = await fetch('/api/v1/catalog/locations', {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal,
  });
  return parseJsonResponse<CatalogLocationOption[]>(response, 'Failed to load catalog locations');
}

export async function fetchCatalogSuggestions(
  q: string,
  signal?: AbortSignal
): Promise<CatalogSuggestionsResponse> {
  const search = new URLSearchParams();
  search.set('q', q.trim());
  const response = await fetch(`/api/v1/catalog/suggestions?${search.toString()}`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal,
  });
  return parseJsonResponse<CatalogSuggestionsResponse>(response, 'Failed to load search suggestions');
}

export async function fetchPagedCatalogRoutes(
  params: FetchPagedRoutesParams
): Promise<PagedCatalogRoutes> {
  const search = new URLSearchParams();
  search.set('page', String(Math.max(0, params.page)));
  search.set('size', String(params.size ?? 6));
  if (params.q?.trim()) search.set('q', params.q.trim());
  if (params.stopId?.trim()) search.set('stopId', params.stopId.trim());
  if (params.cityId?.trim()) search.set('cityId', params.cityId.trim());
  if (params.district?.trim()) search.set('district', params.district.trim());
  if (params.operatorId?.trim()) search.set('operatorId', params.operatorId.trim());
  if (params.serviceType) search.set('serviceType', params.serviceType);
  if (params.tier) search.set('tier', params.tier);
  if (params.isAc !== undefined && params.isAc !== null) {
    search.set('isAc', String(params.isAc));
  }
  if (params.routeIds && params.routeIds.length > 0) {
    search.set('routeIds', params.routeIds.join(','));
  }

  const response = await fetch(`/api/v1/catalog/routes/paged?${search.toString()}`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal: params.signal,
  });
  return parseJsonResponse<PagedCatalogRoutes>(response, 'Failed to fetch bus routes');
}

export async function fetchCatalogRouteDetail(
  routeId: string,
  signal?: AbortSignal,
  reverse = false
): Promise<BusRouteDetail> {
  const qs = reverse ? '?reverse=true' : '';
  const response = await fetch(`/api/v1/catalog/routes/${encodeURIComponent(routeId)}${qs}`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal,
  });
  return parseJsonResponse<BusRouteDetail>(response, 'Failed to fetch route details');
}

export function formatDurationMinutes(minutes: number | null): string {
  if (!minutes || minutes <= 0) return 'Not recorded';
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hrs <= 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
}

export function formatDepartureWindow(
  first: string | null,
  last: string | null
): string {
  if (!first || !last) return 'Not recorded';
  const trimSec = (t: string) => (t.length >= 5 ? t.slice(0, 5) : t);
  const f = trimSec(first);
  const l = trimSec(last);
  return f === l ? `${f} daily` : `${f} – ${l}`;
}

export function formatFrequency(freqMinutes: number | null): string {
  if (!freqMinutes || freqMinutes <= 0) return 'Not recorded';
  if (freqMinutes >= 1440) return '1 scheduled trip/day';
  if (freqMinutes >= 120) return `Approx. every ${Math.round(freqMinutes / 60)}h`;
  return `Approx. every ${freqMinutes}m`;
}

export function formatVerificationLabel(status: string): string {
  switch (status) {
    case 'VERIFIED':
      return 'Catalog status: Verified';
    case 'PARTIAL':
      return 'Catalog status: Partial';
    case 'PENDING':
      return 'Catalog status: Pending review';
    default:
      return 'Directory entry';
  }
}
