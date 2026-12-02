import { useEffect, useRef, useState, type FC } from 'react';
import { Link } from 'react-router-dom';
import { Check, ChevronDown, Eraser, Loader2, UserCheck, Users } from 'lucide-react';
import type { ImportableProfileOption } from './bookingDraft';

interface PassengerImportDropdownProps {
  passengerIndex: number;
  currentFullName: string;
  currentAge: string;
  options: ImportableProfileOption[];
  claimedByKey: Map<string, number>;
  isLoading: boolean;
  loadError: string | null;
  onSelect: (option: ImportableProfileOption) => void;
  onClear: () => void;
}

function formatGenderLabel(gender: ImportableProfileOption['gender']): string {
  if (gender === 'female') return 'Female';
  if (gender === 'male') return 'Male';
  return 'Other';
}

export const PassengerImportDropdown: FC<PassengerImportDropdownProps> = ({
  passengerIndex,
  currentFullName,
  currentAge,
  options,
  claimedByKey,
  isLoading,
  loadError,
  onSelect,
  onClear,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const currentKey = currentFullName.trim().toLowerCase();
  const matchedOption = currentKey
    ? options.find((opt) => opt.identityKey === currentKey)
    : undefined;

  const profileOptions = options.filter((opt) => opt.source === 'profile');
  const preferenceOptions = options.filter((opt) => opt.source === 'preference');
  const hasContent = Boolean(currentFullName.trim() || currentAge.trim());

  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const triggerLabel = isLoading
    ? 'Loading saved...'
    : matchedOption
      ? `${matchedOption.fullName.split(' ')[0]}`
      : 'Import saved / profile';

  const renderOptionRow = (option: ImportableProfileOption) => {
    const claimedSlot = claimedByKey.get(option.identityKey);
    const isSelectedHere = claimedSlot === passengerIndex;
    const isUsedElsewhere = claimedSlot !== undefined && claimedSlot !== passengerIndex;

    return (
      <button
        key={option.id}
        type="button"
        role="option"
        aria-selected={isSelectedHere}
        disabled={isUsedElsewhere}
        tabIndex={isOpen && !isUsedElsewhere ? 0 : -1}
        onClick={() => {
          if (isUsedElsewhere) return;
          onSelect(option);
          setIsOpen(false);
        }}
        className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-2.5 transition-colors ${
          isSelectedHere
            ? 'bg-[#ECFDF5] text-[#065F46] cursor-pointer'
            : isUsedElsewhere
              ? 'bg-slate-50/80 text-slate-400 cursor-not-allowed'
              : 'hover:bg-[#FFF5EC] text-brand cursor-pointer'
        }`}
      >
        <div className="min-w-0">
          <div className="text-xs font-bold truncate">{option.fullName}</div>
          <div
            className={`text-[11px] font-medium truncate ${
              isSelectedHere
                ? 'text-[#047857]'
                : isUsedElsewhere
                  ? 'text-slate-400'
                  : 'text-ink-muted'
            }`}
          >
            {option.age ? `${option.age} yrs · ` : ''}
            {formatGenderLabel(option.gender)}
          </div>
        </div>

        {isSelectedHere ? (
          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#D1FAE5] text-[#065F46] shrink-0">
            <Check className="w-3 h-3" aria-hidden="true" />
            <span>Selected</span>
          </span>
        ) : isUsedElsewhere ? (
          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-200/80 text-slate-600 shrink-0">
            Used in P{claimedSlot + 1}
          </span>
        ) : (
          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FFF4E5] text-accent border border-[#FC7728]/25 shrink-0">
            Import
          </span>
        )}
      </button>
    );
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        id={`passenger-${passengerIndex}-import-trigger`}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        disabled={isLoading}
        onClick={() => setIsOpen((prev) => !prev)}
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all duration-150 cursor-pointer disabled:opacity-60 disabled:cursor-wait ${
          matchedOption
            ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
            : 'bg-surface border-[#D1D5DB] hover:border-[#FC7728] text-brand shadow-2xs'
        }`}
      >
        {isLoading ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#FC7728]" aria-hidden="true" />
        ) : matchedOption ? (
          <UserCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        ) : (
          <Users className="w-3.5 h-3.5 text-[#FC7728] shrink-0" aria-hidden="true" />
        )}
        <span className="max-w-[150px] truncate">{triggerLabel}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 transition-transform duration-150 shrink-0 ${
            isOpen ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {/* Smooth Pop-Up Selection Menu */}
      <div
        role="listbox"
        aria-label={`Import saved profile for Passenger ${passengerIndex + 1}`}
        className={`absolute left-0 sm:left-auto sm:right-0 mt-2 w-72 max-w-[calc(100vw-3.5rem)] sm:w-80 bg-surface rounded-2xl border border-[#EAE8E4] shadow-[0_14px_34px_rgba(11,35,65,0.14)] overflow-hidden z-30 origin-top-left sm:origin-top-right transition-all duration-150 ease-out transform-gpu ${
          isOpen
            ? 'opacity-100 scale-100 translate-y-0 visible pointer-events-auto'
            : 'opacity-0 scale-95 -translate-y-1 invisible pointer-events-none'
        }`}
      >
        {loadError ? (
          <div className="p-3.5 text-xs text-danger bg-[#FFF8F6] font-medium">
            {loadError}
          </div>
        ) : options.length === 0 ? (
          <div className="p-3.5 space-y-2 text-xs text-ink-muted">
            <p className="font-medium">No saved travellers found in your account yet.</p>
            <Link
              to="/profile"
              tabIndex={isOpen ? 0 : -1}
              className="inline-flex items-center font-bold text-accent hover:underline"
            >
              Add co-travellers in Profile Preferences →
            </Link>
          </div>
        ) : (
          <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
            {profileOptions.length > 0 && (
              <div>
                <div className="px-3.5 py-2 bg-[#FBF9F5] border-b border-slate-100 text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                  From My Profile
                </div>
                <div className="divide-y divide-slate-100">
                  {profileOptions.map(renderOptionRow)}
                </div>
              </div>
            )}

            <div>
              <div className="px-3.5 py-2 bg-[#FBF9F5] border-b border-slate-100 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                <span>Saved Preferences</span>
                <span>{preferenceOptions.length} saved</span>
              </div>
              {preferenceOptions.length > 0 ? (
                <div className="divide-y divide-slate-100">
                  {preferenceOptions.map(renderOptionRow)}
                </div>
              ) : (
                <div className="px-3.5 py-2.5 text-[11px] text-ink-muted flex items-center justify-between gap-2">
                  <span>No co-travellers saved yet</span>
                  <Link
                    to="/profile"
                    tabIndex={isOpen ? 0 : -1}
                    className="font-bold text-accent hover:underline shrink-0"
                  >
                    Add in Profile →
                  </Link>
                </div>
              )}
            </div>
          </div>
        )}

        {hasContent && (
          <div className="border-t border-slate-100 bg-[#FBF9F5] p-1.5">
            <button
              type="button"
              tabIndex={isOpen ? 0 : -1}
              onClick={() => {
                onClear();
                setIsOpen(false);
              }}
              className="w-full px-3 py-1.5 rounded-xl text-xs font-semibold text-ink-muted hover:text-brand hover:bg-white flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <Eraser className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Clear Passenger {passengerIndex + 1}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
