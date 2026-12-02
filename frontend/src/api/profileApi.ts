import { tokenStorage, type StoredSavedTraveller, type StoredUser } from '../utils/tokenStorage';
import type { ApiError, BackendUser } from './authApi';

export interface BackendSavedTraveller {
  id?: string | null;
  fullName: string;
  age: number;
  gender: 'female' | 'male' | 'other';
}

export interface BackendUserProfile {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  role: string;
  createdAt: string;
  gender?: string | null;
  emergencyContactName?: string | null;
  emergencyContactPhone?: string | null;
  avatarUrl?: string | null;
  seatPreference?: 'lower_window' | 'upper_sleeper' | 'aisle' | 'any' | null;
  coachPreference?: 'any' | 'ac-sleeper' | 'ac-seater' | 'non-ac' | null;
  preferredBoardingHub?: string | null;
  savedTravellers?: BackendSavedTraveller[] | null;
}

export interface UpdatePersonalProfilePayload {
  fullName: string;
  phone: string;
  gender?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  avatarUrl?: string;
}

export interface UpdateTravelPreferencesPayload {
  seatPreference: 'lower_window' | 'upper_sleeper' | 'aisle' | 'any';
  coachPreference: 'any' | 'ac-sleeper' | 'ac-seater' | 'non-ac';
  preferredBoardingHub: string;
  savedTravellers: BackendSavedTraveller[];
}

export function canSyncWithBackend(): boolean {
  const token = tokenStorage.getToken();
  return token !== 'onego_jwt_token_sample';
}

export function isBackendAuthSession(): boolean {
  const token = tokenStorage.getToken();
  return Boolean(token && token !== 'onego_jwt_token_sample');
}

function buildAuthHeaders(tokenOverride?: string): Record<string, string> {
  const token = tokenOverride || tokenStorage.getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  if (token && token !== 'onego_jwt_token_sample') {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

function extractApiError(response: Response, rawData: unknown, fallback: string): Error & { details?: ApiError; status?: number } {
  if (response.status === 502 || response.status === 503 || response.status === 504) {
    const serverDownMsg = `Backend server is unreachable (${response.status} Bad Gateway). Please make sure the Spring Boot backend is running on port 8080.`;
    const err = new Error(serverDownMsg) as Error & { details?: ApiError; status?: number };
    err.status = response.status;
    err.details = { status: response.status, error: 'Bad Gateway', message: serverDownMsg };
    return err;
  }

  const parsed = rawData && typeof rawData === 'object' ? (rawData as Partial<ApiError>) : null;
  const validationDetail =
    parsed?.validationErrors && typeof parsed.validationErrors === 'object'
      ? Object.values(parsed.validationErrors)[0]
      : undefined;
  const message = validationDetail || parsed?.message || parsed?.error || `${fallback} (${response.status})`;
  const err = new Error(message) as Error & { details?: ApiError; status?: number };
  err.status = response.status;
  if (parsed && typeof parsed.message === 'string') {
    err.details = {
      status: parsed.status ?? response.status,
      error: parsed.error ?? 'Error',
      message: parsed.message,
      validationErrors: parsed.validationErrors,
    };
  }
  return err;
}

function formatMemberSince(createdAt?: string, fallback?: string): string {
  if (!createdAt) return fallback || 'Active Member';
  const parsed = new Date(createdAt);
  if (Number.isNaN(parsed.getTime())) return fallback || 'Active Member';
  return new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(parsed);
}

const DEFAULT_FEMALE_AVATAR =
  'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=256&q=80';
const DEFAULT_MALE_AVATAR =
  'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=256&q=80';

export function mapProfileToStoredUser(
  profile: BackendUserProfile,
  existing?: StoredUser | null,
): StoredUser {
  const fullName = `${profile.firstName || ''} ${profile.lastName || ''}`.trim() || existing?.name || 'Traveller';
  const mappedTravellers: StoredSavedTraveller[] = Array.isArray(profile.savedTravellers)
    ? profile.savedTravellers.map((t, index) => ({
        id: t.id || `trav-db-${index}`,
        fullName: t.fullName,
        age: String(t.age),
        gender: t.gender,
      }))
    : existing?.savedTravellers || [];

  const resolvedGender = profile.gender || existing?.gender;
  const defaultAvatar = resolvedGender === 'Female' ? DEFAULT_FEMALE_AVATAR : DEFAULT_MALE_AVATAR;

  return {
    ...(existing || {}),
    id: profile.id,
    name: fullName,
    email: profile.email,
    phone: profile.phone,
    role: profile.role || existing?.role || 'USER',
    memberSince: formatMemberSince(profile.createdAt, existing?.memberSince),
    avatar: profile.avatarUrl || existing?.avatar || defaultAvatar,
    gender: resolvedGender,
    emergencyContactName: profile.emergencyContactName ?? existing?.emergencyContactName ?? '',
    emergencyContactPhone: profile.emergencyContactPhone ?? existing?.emergencyContactPhone ?? '',
    seatPreference: profile.seatPreference || existing?.seatPreference || 'lower_window',
    coachPreference: profile.coachPreference || existing?.coachPreference || 'any',
    preferredBoardingHub: profile.preferredBoardingHub || existing?.preferredBoardingHub || 'Any Boarding Point',
    savedTravellers: mappedTravellers,
  };
}

export function toBackendTravellers(travellers: StoredSavedTraveller[]): BackendSavedTraveller[] {
  return travellers.slice(0, 6).map((t) => ({
    id: t.id,
    fullName: t.fullName.trim(),
    age: Math.min(120, Math.max(1, Number.parseInt(t.age, 10) || 18)),
    gender: t.gender,
  }));
}

export async function fetchMyProfile(tokenOverride?: string): Promise<BackendUserProfile> {
  const response = await fetch('/api/v1/users/me', {
    method: 'GET',
    headers: buildAuthHeaders(tokenOverride),
    credentials: 'include',
  });

  const data: unknown = await response.json().catch(() => null);
  if (!response.ok || !data || typeof data !== 'object') {
    throw extractApiError(response, data, 'Failed to load profile');
  }
  return data as BackendUserProfile;
}

export async function updatePersonalProfile(
  payload: UpdatePersonalProfilePayload,
): Promise<BackendUserProfile> {
  const response = await fetch('/api/v1/users/me/personal', {
    method: 'PUT',
    headers: buildAuthHeaders(),
    credentials: 'include',
    body: JSON.stringify(payload),
  });

  const data: unknown = await response.json().catch(() => null);
  if (!response.ok || !data || typeof data !== 'object') {
    throw extractApiError(response, data, 'Failed to update personal information');
  }
  return data as BackendUserProfile;
}

export async function updateTravelPreferences(
  payload: UpdateTravelPreferencesPayload,
): Promise<BackendUserProfile> {
  const response = await fetch('/api/v1/users/me/preferences', {
    method: 'PUT',
    headers: buildAuthHeaders(),
    credentials: 'include',
    body: JSON.stringify(payload),
  });

  const data: unknown = await response.json().catch(() => null);
  if (!response.ok || !data || typeof data !== 'object') {
    throw extractApiError(response, data, 'Failed to save travel preferences');
  }
  return data as BackendUserProfile;
}

export async function hydrateStoredUserFromAuth(
  authUser: BackendUser,
  accessToken: string,
  overrides?: Partial<StoredUser>,
): Promise<StoredUser> {
  const fullName = `${authUser.firstName || ''} ${authUser.lastName || ''}`.trim();
  const baseUser: StoredUser = {
    id: authUser.id,
    name: fullName || overrides?.name || 'Verified Commuter',
    email: authUser.email,
    phone: authUser.phone || overrides?.phone || '',
    avatar: DEFAULT_MALE_AVATAR,
    role: authUser.role === 'ADMIN' ? 'Administrator' : 'Verified Traveler',
    memberSince: formatMemberSince(authUser.createdAt, 'Active Member'),
    isStudent: overrides?.isStudent ?? false,
    emergencyContactName: overrides?.emergencyContactName ?? '',
    emergencyContactPhone: overrides?.emergencyContactPhone ?? '',
    gender: overrides?.gender ?? 'Not Specified',
    seatPreference: 'lower_window',
    coachPreference: 'any',
    preferredBoardingHub: 'Any Boarding Point',
    savedTravellers: [],
    ...overrides,
  };

  try {
    const profile = await fetchMyProfile(accessToken);
    const hydrated = mapProfileToStoredUser(profile, baseUser);
    return {
      ...hydrated,
      role: profile.role === 'ADMIN' ? 'Administrator' : overrides?.role || 'Verified Traveler',
      isStudent: overrides?.isStudent ?? baseUser.isStudent,
    };
  } catch {
    return baseUser;
  }
}
