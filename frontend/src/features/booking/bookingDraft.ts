import type { BusTicket } from '../results/types';
import type { SelectedSeatInfo } from '../results/SeatSelectionModal';
import type { BackendUserProfile } from '../../api/profileApi';

export type PassengerGender = 'female' | 'male' | 'other';

export interface PassengerFormEntry {
  seatId: string;
  deck: 'lower' | 'upper';
  price: number;
  seatType: string;
  fullName: string;
  age: string;
  gender: PassengerGender;
}

export interface BookingContactInfo {
  countryCode: string;
  mobile: string;
  email: string;
  whatsappUpdates: boolean;
}

export interface BookingDraft {
  ticket: BusTicket;
  selectedSeats: SelectedSeatInfo[];
  origin: string;
  destination: string;
  boardingStopId?: string;
  droppingStopId?: string;
  dateIso: string;
  journeyDateDisplay: string;
  createdAt: number;
}

export interface ImportableProfileOption {
  id: string;
  identityKey: string;
  fullName: string;
  age: string;
  gender: PassengerGender;
  source: 'profile' | 'preference';
  badge: string;
}

const BOOKING_DRAFT_KEY = 'onego_booking_draft_v1';
const CHECKOUT_PAYLOAD_KEY = 'onego_checkout_session_v1';

export function saveBookingDraft(draft: BookingDraft): void {
  try {
    sessionStorage.setItem(BOOKING_DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // Ignore storage quota issues gracefully
  }
}

export function loadBookingDraft(): BookingDraft | null {
  try {
    const raw = sessionStorage.getItem(BOOKING_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as BookingDraft;
    if (!parsed?.ticket || !Array.isArray(parsed.selectedSeats) || parsed.selectedSeats.length === 0) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveCheckoutPayload(payload: {
  draft: BookingDraft;
  passengers: PassengerFormEntry[];
  contact: BookingContactInfo;
  totalFare: number;
}): void {
  try {
    sessionStorage.setItem(CHECKOUT_PAYLOAD_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota issues gracefully
  }
}

export function normalizeIndianMobile(rawPhone?: string): string {
  if (!rawPhone) return '';
  const digits = rawPhone.replace(/\D/g, '');
  if (digits.length >= 10) {
    return digits.slice(-10);
  }
  return digits;
}

export function normalizeGender(rawGender?: string | null): PassengerGender {
  const lower = (rawGender || '').trim().toLowerCase();
  if (lower === 'female') return 'female';
  if (lower === 'male') return 'male';
  return 'other';
}

export function buildImportableOptionsFromProfile(
  profile: BackendUserProfile | null
): ImportableProfileOption[] {
  if (!profile) return [];

  const options: ImportableProfileOption[] = [];
  const seenKeys = new Set<string>();
  const savedList = Array.isArray(profile.savedTravellers) ? profile.savedTravellers : [];
  const accountFullName = `${profile.firstName || ''} ${profile.lastName || ''}`.trim();

  // 1. Registered user's own account profile (enriched with saved age if they added themselves in preferences)
  if (accountFullName) {
    const accountKey = accountFullName.toLowerCase();
    const matchingSavedSelf = savedList.find(
      (item) => (item.fullName || '').trim().toLowerCase() === accountKey
    );
    seenKeys.add(accountKey);
    const resolvedAge = matchingSavedSelf?.age ? String(matchingSavedSelf.age) : '';
    options.push({
      id: 'account-profile',
      identityKey: accountKey,
      fullName: accountFullName,
      age: resolvedAge,
      gender: normalizeGender(matchingSavedSelf?.gender || profile.gender),
      source: 'profile',
      badge: resolvedAge ? `My Profile · ${resolvedAge} yrs` : 'My Profile',
    });
  }

  // 2. Remaining Saved Travellers configured in Profile -> Travel Preferences (PostgreSQL saved_travellers)
  savedList.forEach((item, index) => {
    const cleanName = (item.fullName || '').trim();
    const key = cleanName.toLowerCase();
    if (!cleanName || seenKeys.has(key)) return;
    seenKeys.add(key);

    const ageStr = item.age ? String(item.age) : '';
    options.push({
      id: item.id || `pref-${index}`,
      identityKey: key,
      fullName: cleanName,
      age: ageStr,
      gender: normalizeGender(item.gender),
      source: 'preference',
      badge: ageStr ? `${ageStr} yrs` : 'Saved',
    });
  });

  return options.slice(0, 7);
}
