import { useCallback, useEffect, useMemo, useState, type FC } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Bus,
  CheckCircle2,
  Headset,
  Mail,
  ShieldCheck,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/useAuth';
import { useToast } from '../context/useToast';
import {
  canSyncWithBackend,
  fetchMyProfile,
  mapProfileToStoredUser,
  type BackendUserProfile,
} from '../api/profileApi';
import { formatInr } from '../features/results/journeyDate';
import { CheckoutStepper } from '../features/booking/CheckoutStepper';
import {
  DesktopJourneySummaryCard,
  MobileCollapsibleSummary,
} from '../features/booking/JourneySummaryCard';
import { PassengerImportDropdown } from '../features/booking/PassengerImportDropdown';
import {
  buildImportableOptionsFromProfile,
  loadBookingDraft,
  normalizeGender,
  normalizeIndianMobile,
  saveBookingDraft,
  saveCheckoutPayload,
  type BookingContactInfo,
  type BookingDraft,
  type ImportableProfileOption,
  type PassengerFormEntry,
  type PassengerGender,
} from '../features/booking/bookingDraft';

interface FieldErrors {
  passengers: Record<number, { fullName?: string; age?: string; gender?: string }>;
  mobile?: string;
  email?: string;
}

function buildInitialPassengers(draft: BookingDraft): PassengerFormEntry[] {
  return draft.selectedSeats.map((seat) => ({
    seatId: seat.id,
    deck: seat.deck,
    price: seat.price,
    seatType: seat.type,
    fullName: '',
    age: '',
    gender: 'female',
  }));
}

export const PassengerDetailsPage: FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, isAuthenticated, updateUser } = useAuth();
  const { toast } = useToast();

  // Resolve draft cleanly from route navigation state or persisted sessionStorage fallback
  const draft: BookingDraft | null = useMemo(() => {
    const stateDraft = (location.state as { draft?: BookingDraft } | null)?.draft ?? null;
    if (stateDraft?.ticket && stateDraft.selectedSeats?.length > 0) {
      return stateDraft;
    }
    return loadBookingDraft();
  }, [location.state]);

  // Keep sessionStorage synced whenever arrived with state draft
  useEffect(() => {
    if (draft) {
      saveBookingDraft(draft);
    }
  }, [draft]);

  const [passengers, setPassengers] = useState<PassengerFormEntry[]>(() =>
    draft ? buildInitialPassengers(draft) : []
  );

  const [contact, setContact] = useState<BookingContactInfo>({
    countryCode: '+91',
    mobile: '',
    email: '',
    whatsappUpdates: false,
  });

  const [errors, setErrors] = useState<FieldErrors>({ passengers: {} });
  const [dbProfile, setDbProfile] = useState<BackendUserProfile | null>(null);
  const [isLoadingDbProfile, setIsLoadingDbProfile] = useState<boolean>(
    () => isAuthenticated && canSyncWithBackend()
  );
  const [dbProfileError, setDbProfileError] = useState<string | null>(null);
  const [confirmedCheckout, setConfirmedCheckout] = useState<{
    passengers: PassengerFormEntry[];
    contact: BookingContactInfo;
    totalFare: number;
  } | null>(null);

  // Fetch user profile & saved travellers directly from PostgreSQL backend API (no localStorage fallback)
  useEffect(() => {
    if (!isAuthenticated || !canSyncWithBackend()) return;

    let cancelled = false;
    fetchMyProfile()
      .then((profile) => {
        if (cancelled) return;
        setDbProfile(profile);
        setDbProfileError(null);
        updateUser(mapProfileToStoredUser(profile, user));

        const cleanedMobile = normalizeIndianMobile(profile.phone);
        setContact((prev) => ({
          ...prev,
          mobile: prev.mobile || cleanedMobile,
          email: prev.email || profile.email || '',
        }));
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const message =
          err instanceof Error ? err.message : 'Unable to load saved travellers from server.';
        setDbProfileError(message);
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoadingDbProfile(false);
        }
      });

    return () => {
      cancelled = true;
    };
    // Fetch live DB profile on mount/auth change only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated]);

  useEffect(() => {
    if (!confirmedCheckout) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setConfirmedCheckout(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmedCheckout]);

  const importOptions = useMemo(
    () => (isAuthenticated ? buildImportableOptionsFromProfile(dbProfile) : []),
    [isAuthenticated, dbProfile]
  );

  const accountProfileOption = useMemo(
    () => importOptions.find((opt) => opt.source === 'profile') ?? null,
    [importOptions]
  );

  // Map every currently entered/imported identity key -> passenger index to strictly forbid duplicates
  const claimedByKey = useMemo(() => {
    const map = new Map<string, number>();
    passengers.forEach((entry, idx) => {
      const key = entry.fullName.trim().toLowerCase();
      if (key && !map.has(key)) {
        map.set(key, idx);
      }
    });
    return map;
  }, [passengers]);

  const isAccountProfileImported = Boolean(
    accountProfileOption && claimedByKey.has(accountProfileOption.identityKey)
  );

  const handleImportFromProfile = useCallback(() => {
    if (!isAuthenticated || passengers.length === 0) return;

    if (isLoadingDbProfile) {
      toast.info('Loading your profile from database...');
      return;
    }

    if (!dbProfile || !accountProfileOption) {
      toast.error(dbProfileError || 'Could not load your registered profile from the server.');
      return;
    }

    const cleanedMobile = normalizeIndianMobile(dbProfile.phone);
    setContact((prev) => ({
      ...prev,
      mobile: cleanedMobile || prev.mobile,
      email: dbProfile.email || prev.email,
    }));

    const alreadyClaimedIdx = claimedByKey.get(accountProfileOption.identityKey);
    if (alreadyClaimedIdx !== undefined) {
      toast.info(
        `${accountProfileOption.fullName} is already imported in Passenger ${alreadyClaimedIdx + 1}.`
      );
      return;
    }

    const emptyIdx = passengers.findIndex((p) => !p.fullName.trim());
    const targetIdx = emptyIdx !== -1 ? emptyIdx : 0;

    setPassengers((prev) =>
      prev.map((entry, idx) =>
        idx === targetIdx
          ? {
              ...entry,
              fullName: accountProfileOption.fullName,
              age: accountProfileOption.age || entry.age,
              gender: accountProfileOption.gender,
            }
          : entry
      )
    );

    setErrors((prev) => {
      const nextPass = { ...prev.passengers };
      delete nextPass[targetIdx];
      return {
        ...prev,
        mobile: cleanedMobile.length === 10 ? undefined : prev.mobile,
        passengers: nextPass,
      };
    });

    toast.success(
      `Imported ${accountProfileOption.fullName} into Passenger ${targetIdx + 1} & filled booking contact.`
    );
  }, [
    isAuthenticated,
    passengers,
    isLoadingDbProfile,
    dbProfile,
    accountProfileOption,
    dbProfileError,
    claimedByKey,
    toast,
  ]);

  const handleSelectOptionForPassenger = useCallback(
    (passengerIndex: number, option: ImportableProfileOption) => {
      const claimedSlot = claimedByKey.get(option.identityKey);
      if (claimedSlot !== undefined && claimedSlot !== passengerIndex) {
        toast.warning(
          `${option.fullName} is already assigned to Passenger ${claimedSlot + 1}. Duplicate profile import is not allowed.`
        );
        return;
      }

      setPassengers((prev) =>
        prev.map((entry, idx) =>
          idx === passengerIndex
            ? {
                ...entry,
                fullName: option.fullName,
                age: option.age,
                gender: normalizeGender(option.gender),
              }
            : entry
        )
      );

      setErrors((prev) => {
        const nextPass = { ...prev.passengers };
        delete nextPass[passengerIndex];
        return { ...prev, passengers: nextPass };
      });

      toast.success(`Imported ${option.fullName} into Passenger ${passengerIndex + 1}.`);
    },
    [claimedByKey, toast]
  );

  const handleClearPassenger = useCallback((passengerIndex: number) => {
    setPassengers((prev) =>
      prev.map((entry, idx) =>
        idx === passengerIndex
          ? {
              ...entry,
              fullName: '',
              age: '',
              gender: 'female',
            }
          : entry
      )
    );
    setErrors((prev) => {
      const nextPass = { ...prev.passengers };
      delete nextPass[passengerIndex];
      return { ...prev, passengers: nextPass };
    });
  }, []);

  const updatePassengerField = useCallback(
    <K extends keyof PassengerFormEntry>(index: number, field: K, value: PassengerFormEntry[K]) => {
      setPassengers((prev) =>
        prev.map((entry, idx) => (idx === index ? { ...entry, [field]: value } : entry))
      );
      setErrors((prev) => {
        const nextPass = { ...prev.passengers };
        if (nextPass[index]) {
          nextPass[index] = { ...nextPass[index], [field]: undefined };
        }
        return { ...prev, passengers: nextPass };
      });
    },
    []
  );

  const handleBackToStep = useCallback(
    (targetStep: 'seats' | 'destination') => {
      if (!draft) {
        navigate('/results');
        return;
      }
      const params = new URLSearchParams({
        from: draft.origin,
        to: draft.destination,
        date: draft.dateIso,
      });
      navigate(`/results?${params.toString()}`, {
        state: {
          from: draft.origin,
          to: draft.destination,
          date: draft.dateIso,
          reopenStep: targetStep,
          reopenTicket: draft.ticket,
          reopenSeatIds: draft.selectedSeats.map((s) => s.id),
          reopenSelectedSeats: draft.selectedSeats,
          reopenBoardingStopId: draft.boardingStopId,
          reopenDroppingStopId: draft.droppingStopId,
        },
      });
    },
    [draft, navigate]
  );

  const validateAndContinue = useCallback(() => {
    if (!draft) return;

    const nextErrors: FieldErrors = { passengers: {} };
    let firstInvalidId: string | null = null;

    passengers.forEach((p, idx) => {
      const pErr: { fullName?: string; age?: string } = {};
      if (!p.fullName.trim() || p.fullName.trim().length < 2) {
        pErr.fullName = 'Please enter full name (min 2 characters).';
        if (!firstInvalidId) firstInvalidId = `passenger-${idx}-name`;
      }
      const parsedAge = Number(p.age);
      if (!p.age.trim() || !Number.isInteger(parsedAge) || parsedAge < 1 || parsedAge > 120) {
        pErr.age = 'Enter valid age (1–120).';
        if (!firstInvalidId) firstInvalidId = `passenger-${idx}-age`;
      }
      if (pErr.fullName || pErr.age) {
        nextErrors.passengers[idx] = pErr;
      }
    });

    const cleanedMobile = contact.mobile.replace(/\D/g, '');
    if (cleanedMobile.length !== 10 || !/^[6-9]\d{9}$/.test(cleanedMobile)) {
      nextErrors.mobile = 'Enter a valid 10-digit Indian mobile number.';
      if (!firstInvalidId) firstInvalidId = 'booking-mobile-number';
    }

    if (contact.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email.trim())) {
      nextErrors.email = 'Enter a valid email address or leave blank.';
      if (!firstInvalidId) firstInvalidId = 'booking-email-address';
    }

    const hasPassengerErrors = Object.keys(nextErrors.passengers).length > 0;
    if (hasPassengerErrors || nextErrors.mobile || nextErrors.email) {
      setErrors(nextErrors);
      toast.warning('Please complete the highlighted passenger & contact details.');
      if (firstInvalidId) {
        const el = document.getElementById(firstInvalidId);
        el?.focus();
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      return;
    }

    const sanitizedContact: BookingContactInfo = {
      ...contact,
      mobile: cleanedMobile,
      email: contact.email.trim(),
    };
    const totalFare = draft.selectedSeats.reduce((sum, s) => sum + s.price, 0);

    saveCheckoutPayload({
      draft,
      passengers,
      contact: sanitizedContact,
      totalFare,
    });

    setConfirmedCheckout({
      passengers,
      contact: sanitizedContact,
      totalFare,
    });
    toast.success('Passenger details verified! Ready for payment step.');
  }, [draft, passengers, contact, toast]);

  // Empty/Expired Draft Recovery View
  if (!draft) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-16 text-center space-y-5">
        <div className="w-16 h-16 rounded-2xl bg-[#FFF4E5] text-[#FC7728] mx-auto flex items-center justify-center">
          <Bus className="w-8 h-8" aria-hidden="true" />
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-brand tracking-tight">
          No seats selected yet
        </h1>
        <p className="text-sm sm:text-base text-ink-muted max-w-md mx-auto">
          Choose a bus and pick your preferred seats first so we can prepare your passenger checkout form.
        </p>
        <Link
          to="/results"
          className="inline-flex items-center gap-2 min-h-[46px] px-6 py-3 rounded-xl bg-[#FC7728] hover:bg-[#eb671b] text-[#0B2341] font-extrabold text-sm shadow-xs transition-colors"
        >
          <span>Browse buses</span>
          <ArrowRight className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
        </Link>
      </div>
    );
  }

  const totalFare = draft.selectedSeats.reduce((sum, s) => sum + s.price, 0);
  const seatCount = draft.selectedSeats.length;

  return (
    <div className="min-h-[calc(100vh-5rem)] flex flex-col justify-between bg-canvas pb-24 lg:pb-0">
      <div>
        {/* Centered, State-Driven Checkout Stepper below Floating Navbar */}
        <CheckoutStepper
          currentStep={confirmedCheckout ? 'payment' : 'passengers'}
          completedSteps={
            confirmedCheckout
              ? ['seats', 'destination', 'passengers']
              : ['seats', 'destination']
          }
          onStepSelect={(step) => {
            if (step === 'seats') handleBackToStep('seats');
            if (step === 'destination') handleBackToStep('destination');
            if (step === 'passengers' && confirmedCheckout) {
              setConfirmedCheckout(null);
            }
          }}
          rightSlot={
            <Link
              to="/faq"
              className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-brand hover:text-[#FC7728] px-3 py-1.5 rounded-xl border border-[#EAE8E4] bg-surface shadow-2xs transition-colors"
            >
              <Headset className="w-4 h-4" aria-hidden="true" />
              <span>Help</span>
            </Link>
          }
        />

        {/* Main Checkout Content — tight top spacing for full laptop/desktop viewport visibility */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-2.5 sm:pt-3 pb-6 w-full">
          {/* Back Navigation + Mobile Help Link */}
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => handleBackToStep('destination')}
              className="inline-flex items-center gap-1.5 text-accent font-bold text-xs sm:text-sm tracking-wide hover:underline cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <ArrowLeft className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
              <span>Back to boarding &amp; drop</span>
            </button>

            <Link
              to="/faq"
              className="md:hidden inline-flex items-center gap-1.5 text-xs font-semibold text-brand hover:text-[#FC7728] px-2.5 py-1 rounded-full border border-[#E2E5E9] bg-surface transition-colors"
            >
              <Headset className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Help</span>
            </Link>
          </div>

          {/* Page Title */}
          <header className="mb-4 sm:mb-5">
            <h1 className="text-2xl sm:text-[32px] font-extrabold text-brand tracking-tight leading-tight">
              Enter passenger details
            </h1>
            <p className="text-ink-muted text-xs sm:text-sm mt-0.5 font-medium">
              Add one traveller for each selected seat.
            </p>
          </header>

          {/* Mobile Collapsible Journey Summary Strip (< lg) */}
          <div className="mb-4 lg:hidden">
            <MobileCollapsibleSummary draft={draft} />
          </div>

          {/* 2-Column Layout */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 xl:gap-8 items-start">
            {/* LEFT COLUMN: Travellers + Booking Contact */}
            <section aria-label="Passenger and Contact Forms" className="lg:col-span-7 space-y-5">
              {/* TRAVELLERS CARD */}
              <article className="bg-surface rounded-2xl border border-[#E2E5E9] shadow-xs p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
                  <div className="flex items-center gap-2.5">
                    <Users className="w-5 h-5 sm:w-6 sm:h-6 text-brand" aria-hidden="true" />
                    <h2 className="text-lg sm:text-xl font-bold text-brand">Travellers</h2>
                  </div>

                  {isAuthenticated ? (
                    <button
                      type="button"
                      disabled={isLoadingDbProfile}
                      onClick={handleImportFromProfile}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer disabled:opacity-60 disabled:cursor-wait ${
                        isAccountProfileImported
                          ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                          : 'bg-[#FFF4E5] border-[#FC7728]/30 text-accent hover:bg-[#FFE8CC]'
                      }`}
                    >
                      <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        {isLoadingDbProfile
                          ? 'Loading profile...'
                          : isAccountProfileImported
                            ? 'Imported from profile'
                            : 'Import from profile'}
                      </span>
                    </button>
                  ) : (
                    <Link
                      to="/login"
                      state={{ from: location }}
                      className="text-accent font-bold text-xs sm:text-sm hover:underline inline-flex items-center gap-1"
                    >
                      <span>Sign in for saved travellers</span>
                      <span aria-hidden="true">→</span>
                    </Link>
                  )}
                </div>

                {/* Dynamic Passenger Inputs (1 per Selected Seat) */}
                <div className="pt-4 sm:pt-5 space-y-5">
                  {passengers.map((passenger, index) => {
                    const pError = errors.passengers[index] || {};
                    const deckLabel = passenger.deck === 'upper' ? 'Upper deck' : 'Lower deck';

                    return (
                      <div key={passenger.seatId}>
                        {index > 0 && <hr className="border-slate-200 mb-6" />}

                        <fieldset className="space-y-3">
                          <legend className="sr-only">
                            Passenger {index + 1} ({passenger.seatId} · {deckLabel})
                          </legend>
                          <div className="flex flex-wrap items-center justify-between gap-2.5">
                            <div className="flex flex-wrap items-center gap-2.5">
                              <h3 className="text-base sm:text-lg font-bold text-brand">
                                Passenger {index + 1}
                              </h3>
                              <span className="inline-flex items-center gap-1.5 bg-[#E0F0FE] text-[#00558F] px-2.5 py-0.5 rounded-md text-xs font-semibold border border-blue-100 tabular-nums">
                                <span>
                                  {passenger.seatId} · {deckLabel}
                                </span>
                              </span>
                            </div>

                            {isAuthenticated && (
                              <PassengerImportDropdown
                                passengerIndex={index}
                                currentFullName={passenger.fullName}
                                currentAge={passenger.age}
                                options={importOptions}
                                claimedByKey={claimedByKey}
                                isLoading={isLoadingDbProfile}
                                loadError={dbProfileError}
                                onSelect={(option) =>
                                  handleSelectOptionForPassenger(index, option)
                                }
                                onClear={() => handleClearPassenger(index)}
                              />
                            )}
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5 pt-1">
                            {/* Full Name */}
                            <div className="sm:col-span-6">
                              <label
                                htmlFor={`passenger-${index}-name`}
                                className="block text-xs font-semibold text-slate-700 mb-1"
                              >
                                Full name
                              </label>
                              <input
                                id={`passenger-${index}-name`}
                                type="text"
                                autoComplete="name"
                                placeholder="Enter full name"
                                value={passenger.fullName}
                                onChange={(e) =>
                                  updatePassengerField(index, 'fullName', e.target.value)
                                }
                                aria-invalid={Boolean(pError.fullName)}
                                className={`w-full rounded-xl border px-3.5 py-2.5 text-sm font-medium text-brand bg-surface outline-none transition-colors ${
                                  pError.fullName
                                    ? 'border-danger focus:ring-2 focus:ring-danger/20'
                                    : 'border-[#D1D5DB] focus:border-[#0B2341] focus:ring-2 focus:ring-[#0B2341]/15'
                                }`}
                              />
                              {pError.fullName && (
                                <p className="text-[11px] font-semibold text-danger mt-1">
                                  {pError.fullName}
                                </p>
                              )}
                            </div>

                            {/* Age */}
                            <div className="grid grid-cols-2 sm:contents gap-3">
                              <div className="sm:col-span-3">
                                <label
                                  htmlFor={`passenger-${index}-age`}
                                  className="block text-xs font-semibold text-slate-700 mb-1"
                                >
                                  Age
                                </label>
                                <input
                                  id={`passenger-${index}-age`}
                                  type="number"
                                  min={1}
                                  max={120}
                                  inputMode="numeric"
                                  placeholder="Age"
                                  value={passenger.age}
                                  onChange={(e) =>
                                    updatePassengerField(index, 'age', e.target.value)
                                  }
                                  aria-invalid={Boolean(pError.age)}
                                  className={`w-full rounded-xl border px-3.5 py-2.5 text-sm font-medium text-brand bg-surface outline-none transition-colors tabular-nums ${
                                    pError.age
                                      ? 'border-danger focus:ring-2 focus:ring-danger/20'
                                      : 'border-[#D1D5DB] focus:border-[#0B2341] focus:ring-2 focus:ring-[#0B2341]/15'
                                  }`}
                                />
                                {pError.age && (
                                  <p className="text-[11px] font-semibold text-danger mt-1">
                                    {pError.age}
                                  </p>
                                )}
                              </div>

                              {/* Gender */}
                              <div className="sm:col-span-3">
                                <label
                                  htmlFor={`passenger-${index}-gender`}
                                  className="block text-xs font-semibold text-slate-700 mb-1"
                                >
                                  Gender
                                </label>
                                <select
                                  id={`passenger-${index}-gender`}
                                  value={passenger.gender}
                                  onChange={(e) =>
                                    updatePassengerField(
                                      index,
                                      'gender',
                                      e.target.value as PassengerGender
                                    )
                                  }
                                  className="w-full rounded-xl border border-[#D1D5DB] px-3 py-2.5 text-sm font-medium text-brand bg-surface outline-none focus:border-[#0B2341] focus:ring-2 focus:ring-[#0B2341]/15 cursor-pointer"
                                >
                                  <option value="female">Female</option>
                                  <option value="male">Male</option>
                                  <option value="other">Other</option>
                                </select>
                              </div>
                            </div>
                          </div>
                        </fieldset>
                      </div>
                    );
                  })}
                </div>
              </article>

              {/* BOOKING CONTACT CARD */}
              <article className="bg-surface rounded-2xl border border-[#E2E5E9] shadow-xs p-5 sm:p-6">
                <div className="space-y-1 mb-4">
                  <div className="flex items-center gap-2.5">
                    <Mail className="w-5 h-5 sm:w-6 sm:h-6 text-brand" aria-hidden="true" />
                    <h2 className="text-lg sm:text-xl font-bold text-brand">Booking contact</h2>
                  </div>
                  <p className="text-xs text-ink-muted pl-7 sm:pl-8">
                    Your ticket and boarding updates will be sent here.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Mobile Number */}
                  <div>
                    <label
                      htmlFor="booking-mobile-number"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Mobile number
                    </label>
                    <div
                      className={`flex rounded-xl border overflow-hidden bg-surface transition-colors ${
                        errors.mobile
                          ? 'border-danger focus-within:ring-2 focus-within:ring-danger/20'
                          : 'border-[#D1D5DB] focus-within:border-[#0B2341] focus-within:ring-2 focus-within:ring-[#0B2341]/15'
                      }`}
                    >
                      <div className="flex items-center px-3 bg-slate-50 border-r border-[#D1D5DB] text-sm font-bold text-brand select-none">
                        +91
                      </div>
                      <input
                        id="booking-mobile-number"
                        type="tel"
                        inputMode="numeric"
                        maxLength={10}
                        placeholder="10-digit number"
                        value={contact.mobile}
                        onChange={(e) => {
                          const digits = e.target.value.replace(/\D/g, '').slice(0, 10);
                          setContact((prev) => ({ ...prev, mobile: digits }));
                          if (errors.mobile) {
                            setErrors((prev) => ({ ...prev, mobile: undefined }));
                          }
                        }}
                        aria-invalid={Boolean(errors.mobile)}
                        className="border-0 focus:ring-0 text-sm font-medium py-2.5 px-3 flex-1 w-full outline-none text-brand tabular-nums"
                      />
                    </div>
                    {errors.mobile && (
                      <p className="text-[11px] font-semibold text-danger mt-1">{errors.mobile}</p>
                    )}
                  </div>

                  {/* Email (Optional) */}
                  <div>
                    <label
                      htmlFor="booking-email-address"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Email (optional)
                    </label>
                    <input
                      id="booking-email-address"
                      type="email"
                      autoComplete="email"
                      placeholder="you@example.com"
                      value={contact.email}
                      onChange={(e) => {
                        setContact((prev) => ({ ...prev, email: e.target.value }));
                        if (errors.email) {
                          setErrors((prev) => ({ ...prev, email: undefined }));
                        }
                      }}
                      aria-invalid={Boolean(errors.email)}
                      className={`w-full rounded-xl border px-3.5 py-2.5 text-sm font-medium text-brand bg-surface outline-none transition-colors ${
                        errors.email
                          ? 'border-danger focus:ring-2 focus:ring-danger/20'
                          : 'border-[#D1D5DB] focus:border-[#0B2341] focus:ring-2 focus:ring-[#0B2341]/15'
                      }`}
                    />
                    {errors.email && (
                      <p className="text-[11px] font-semibold text-danger mt-1">{errors.email}</p>
                    )}
                  </div>
                </div>

                {/* WhatsApp Opt-In */}
                <div className="mt-4 flex items-center">
                  <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
                    <input
                      id="booking-whatsapp-updates"
                      type="checkbox"
                      checked={contact.whatsappUpdates}
                      onChange={(e) =>
                        setContact((prev) => ({ ...prev, whatsappUpdates: e.target.checked }))
                      }
                      className="w-4 h-4 rounded border-slate-300 text-[#FC7728] accent-[#FC7728] focus:ring-[#FC7728] cursor-pointer"
                    />
                    <span className="text-xs sm:text-sm font-medium text-brand">
                      Send trip updates on WhatsApp
                    </span>
                  </label>
                </div>
              </article>
            </section>

            {/* RIGHT COLUMN: Desktop Perforated Journey Summary */}
            <DesktopJourneySummaryCard draft={draft} onContinueToPayment={validateAndContinue} />
          </div>
        </div>
      </div>

      {/* Minimal Secure Checkout Footer (Desktop) */}
      <footer className="hidden lg:block mt-10 py-4 border-t border-[#E2E5E9] bg-surface text-center text-xs text-ink-muted">
        <div className="max-w-7xl mx-auto px-4 flex items-center justify-center gap-2">
          <ShieldCheck className="w-3.5 h-3.5 text-[#059669]" aria-hidden="true" />
          <p>© {new Date().getFullYear()} One Go Bus. All rights reserved. Secure 256-bit SSL encrypted checkout.</p>
        </div>
      </footer>

      {/* Mobile Sticky Bottom Action Bar (< lg) */}
      <aside
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-surface border-t border-[#E2E5E9] px-4 py-3 shadow-[0_-4px_16px_rgba(11,35,65,0.08)]"
        aria-label="Mobile fare and continue bar"
      >
        <div className="max-w-lg mx-auto flex items-center justify-between gap-3">
          <div className="flex flex-col">
            <span className="text-[10px] text-ink-muted font-bold uppercase tracking-wider">
              Total fare
            </span>
            <div className="flex items-baseline gap-1.5">
              <span className="text-xl font-extrabold text-brand tabular-nums">
                {formatInr(totalFare)}
              </span>
              <span className="text-[11px] text-ink-muted font-medium">
                for {seatCount} {seatCount === 1 ? 'seat' : 'seats'}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={validateAndContinue}
            className="flex-1 max-w-[240px] min-h-[46px] bg-[#FC7728] hover:bg-[#e86a1f] active:scale-[0.98] transition-all text-[#0B2341] font-extrabold text-sm py-3 px-4 rounded-xl shadow-sm flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <span>Continue to payment</span>
            <ArrowRight className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
          </button>
        </div>
      </aside>

      {/* Validated Payment Stage Handoff Dialog */}
      {confirmedCheckout && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="payment-ready-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#000D21]/55 backdrop-blur-xs animate-modal-backdrop-in"
        >
          <div className="w-full max-w-lg bg-surface rounded-2xl p-6 sm:p-7 border border-[#EAE8E4] shadow-2xl animate-modal-scale-in relative text-brand">
            <button
              type="button"
              onClick={() => setConfirmedCheckout(null)}
              aria-label="Close payment handoff dialog"
              className="absolute top-4 right-4 w-9 h-9 rounded-full bg-surface-2 hover:bg-surface-3 text-ink-muted hover:text-brand flex items-center justify-center cursor-pointer transition-colors"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#065F46] bg-[#ECFDF5] border border-[#A7F3D0] px-2.5 py-0.5 rounded-full">
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Passengers Verified</span>
            </div>

            <h3 id="payment-ready-title" className="text-2xl font-extrabold text-brand mt-2">
              Ready for payment
            </h3>
            <p className="text-xs text-ink-muted mt-0.5 mb-4">
              {draft.origin} → {draft.destination} • {draft.journeyDateDisplay} • {draft.ticket.operator}
            </p>

            <div className="p-4 rounded-xl bg-surface-2/70 border border-[#EAE8E4] space-y-2.5 text-xs mb-5">
              {confirmedCheckout.passengers.map((p, idx) => (
                <div key={p.seatId} className="flex justify-between items-center gap-2">
                  <span className="font-semibold text-brand">
                    {idx + 1}. {p.fullName} ({p.age}, {p.gender})
                  </span>
                  <span className="px-2 py-0.5 rounded bg-[#E0F0FE] text-[#00558F] font-bold tabular-nums">
                    {p.seatId}
                  </span>
                </div>
              ))}
              <div className="pt-2 border-t border-[#EAE8E4] flex justify-between items-center">
                <span className="text-ink-muted">Booking contact:</span>
                <span className="font-semibold text-brand tabular-nums">
                  +91 {confirmedCheckout.contact.mobile}
                  {confirmedCheckout.contact.email ? ` • ${confirmedCheckout.contact.email}` : ''}
                </span>
              </div>
              <div className="pt-2 border-t border-[#EAE8E4] flex justify-between items-center">
                <span className="text-ink-muted font-medium">Total payable:</span>
                <span className="font-extrabold text-lg text-brand tabular-nums">
                  {formatInr(confirmedCheckout.totalFare)}
                </span>
              </div>
            </div>

            <p className="text-xs text-ink-muted mb-5 leading-relaxed">
              Your passenger roster has been validated and saved locally. The Step 4 Confirm &amp; Pay gateway will be connected in the next sprint phase.
            </p>

            <div className="flex flex-col sm:flex-row gap-3">
              <button
                type="button"
                onClick={() => setConfirmedCheckout(null)}
                className="w-full sm:w-1/2 min-h-[44px] py-2.5 rounded-xl border border-[#EAE8E4] hover:bg-surface-2 text-brand font-bold text-xs transition-colors cursor-pointer"
              >
                Edit details
              </button>
              <button
                type="button"
                onClick={() =>
                  navigate(
                    `/results?from=${encodeURIComponent(draft.origin)}&to=${encodeURIComponent(
                      draft.destination
                    )}&date=${encodeURIComponent(draft.dateIso)}`
                  )
                }
                className="w-full sm:w-1/2 min-h-[44px] py-2.5 rounded-xl bg-[#FC7728] hover:bg-[#eb671b] text-[#0B2341] font-extrabold text-xs transition-colors cursor-pointer"
              >
                Back to results
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default PassengerDetailsPage;
