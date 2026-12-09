import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FC,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';

export interface StopPointOption {
  stopId: string;
  stopSequence: number;
  stopName: string;
  locality: string;
  district: string;
  badgeText: string;
}

interface StopPointDropdownProps {
  id: string;
  label: string;
  accent: 'pickup' | 'dropoff';
  rowPosition?: 'top' | 'bottom' | 'standalone';
  options: StopPointOption[];
  selectedStopId: string;
  scheduledTime?: string | null;
  onSelect: (option: StopPointOption) => void;
  disabled?: boolean;
}

export const StopPointDropdown: FC<StopPointDropdownProps> = ({
  id,
  label,
  accent,
  rowPosition = 'standalone',
  options,
  selectedStopId,
  scheduledTime,
  onSelect,
  disabled = false,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [openUpward, setOpenUpward] = useState(false);
  const [menuListMaxHeight, setMenuListMaxHeight] = useState(235);
  const [filterText, setFilterText] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(-1);

  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.stopId === selectedStopId) ?? options[0] ?? null,
    [options, selectedStopId]
  );

  const showSearch = options.length > 4;
  const isPickup = accent === 'pickup';

  const filteredOptions = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) =>
        opt.stopName.toLowerCase().includes(q) ||
        opt.locality.toLowerCase().includes(q) ||
        opt.district.toLowerCase().includes(q)
    );
  }, [options, filterText]);

  useEffect(() => {
    if (!isOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
        setFilterText('');
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [isOpen]);

  useEffect(() => {
    if (isOpen && showSearch) {
      window.setTimeout(() => searchInputRef.current?.focus(), 40);
    }
  }, [isOpen, showSearch]);

  const handleToggle = () => {
    if (disabled || options.length === 0) return;
    setIsOpen((prev) => {
      const next = !prev;
      if (next) {
        if (containerRef.current) {
          const rect = containerRef.current.getBoundingClientRect();
          const scrollParent = containerRef.current.closest(
            '[data-modal-scroll-body]'
          ) as HTMLElement | null;
          const boundaryTop = scrollParent ? scrollParent.getBoundingClientRect().top : 0;
          const boundaryBottom = scrollParent
            ? scrollParent.getBoundingClientRect().bottom
            : window.innerHeight;
          const spaceBelow = boundaryBottom - rect.bottom;
          const spaceAbove = rect.top - boundaryTop;
          const shouldOpenUp = spaceBelow < 225 && spaceAbove > spaceBelow;
          const availableSpace = Math.max(155, shouldOpenUp ? spaceAbove : spaceBelow);
          const filterChromeHeight = showSearch ? 60 : 16;
          setOpenUpward(shouldOpenUp);
          setMenuListMaxHeight(Math.max(135, Math.min(250, availableSpace - filterChromeHeight)));
        }
        const idx = options.findIndex((o) => o.stopId === selectedStopId);
        setHighlightedIndex(idx >= 0 ? idx : 0);
      } else {
        setFilterText('');
      }
      return next;
    });
  };

  const handleChoose = (option: StopPointOption) => {
    onSelect(option);
    setIsOpen(false);
    setFilterText('');
    setHighlightedIndex(-1);
  };

  const handleKeyDown = (e: ReactKeyboardEvent) => {
    if (!isOpen) {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') {
        e.preventDefault();
        handleToggle();
      }
      return;
    }

    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setIsOpen(false);
      setFilterText('');
      return;
    }

    if (filteredOptions.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev + 1) % filteredOptions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev <= 0 ? filteredOptions.length - 1 : prev - 1));
    } else if (e.key === 'Enter' && highlightedIndex >= 0 && filteredOptions[highlightedIndex]) {
      e.preventDefault();
      handleChoose(filteredOptions[highlightedIndex]);
    }
  };

  const isTopRow = rowPosition === 'top';
  const isBottomRow = rowPosition === 'bottom';
  const roundedTriggerClass = isTopRow
    ? 'rounded-t-2xl border-b border-[#EAE8E4]'
    : isBottomRow
    ? 'rounded-b-2xl'
    : 'rounded-2xl border border-[#EAE8E4]';

  const openFillClass = isOpen
    ? isPickup
      ? 'bg-[#ECFDF5]/65'
      : 'bg-[#FFF5EC]/80'
    : 'bg-white/85 hover:bg-[#FBF9F5]';

  const secondaryLine = selectedOption
    ? [selectedOption.locality, selectedOption.district].filter(Boolean).join(', ')
    : '';

  return (
    <div
      ref={containerRef}
      className={`relative ${isOpen ? 'z-30' : 'z-10'}`}
      onKeyDown={handleKeyDown}
    >
      <button
        id={id}
        type="button"
        disabled={disabled || options.length === 0}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-label={`${label}: ${selectedOption?.stopName ?? 'None'}`}
        onClick={handleToggle}
        className={`w-full text-left px-4 py-3.5 flex items-stretch gap-3.5 transition-all duration-200 ease-out ${roundedTriggerClass} ${openFillClass} ${
          disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
        } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#FC7728]`}
      >
        {/* Left Accent Marker + Smooth Gradient Connector Track */}
        <div className="w-5 flex flex-col items-center shrink-0 self-stretch" aria-hidden="true">
          <div className="h-[18px] w-full flex items-end justify-center shrink-0">
            {isBottomRow && (
              <span className="w-[2px] h-full bg-gradient-to-b from-[#16834A]/45 to-[#FC7728]/55 rounded-full" />
            )}
          </div>
          {isPickup ? (
            <span className="w-3 h-3 rounded-full bg-[#16834A] ring-4 ring-[#E3F6EC] shrink-0 my-0.5" />
          ) : (
            <span className="w-3 h-3 rounded-[3px] bg-[#FC7728] ring-4 ring-[#FFF4E5] shrink-0 my-0.5" />
          )}
          <div className="flex-1 w-full flex items-stretch justify-center min-h-[10px]">
            {isTopRow && (
              <span className="w-[2px] h-full bg-gradient-to-b from-[#16834A]/55 to-[#FC7728]/45 rounded-full" />
            )}
          </div>
        </div>

        {/* Center Label + Selected Stop */}
        <div className="flex-1 min-w-0 py-0.5">
          <span
            className={`block text-[11px] font-bold uppercase tracking-[0.06em] ${
              isPickup ? 'text-[#00522C]' : 'text-[#A04100]'
            }`}
          >
            {label}
          </span>
          <p className="text-[15px] sm:text-[16px] font-bold text-[#0B2341] leading-snug mt-0.5 truncate">
            {selectedOption ? selectedOption.stopName : 'No stops listed'}
          </p>
          {secondaryLine && (
            <p className="text-[13px] font-normal text-[#44474E] truncate mt-0.5">
              {secondaryLine}
            </p>
          )}
        </div>

        {/* Right Scheduled Time (when known) + Smooth Chevron */}
        <div className="flex items-center gap-2 shrink-0 self-center">
          {scheduledTime && (
            <span className="px-2 py-0.5 rounded-full bg-[#FBF9F5] border border-[#EAE8E4] text-[12px] font-bold text-[#0B2341] tabular-nums">
              {scheduledTime}
            </span>
          )}
          <ChevronDown
            className={`w-4 h-4 text-[#44474E] transition-transform duration-200 ${
              isOpen ? 'rotate-180 text-[#0B2341]' : ''
            }`}
            aria-hidden="true"
          />
        </div>
      </button>

      {isOpen && (
        <div
          role="listbox"
          aria-label={label}
          className={`absolute left-0 right-0 z-40 rounded-2xl bg-[#FFFFFF] border border-[#EAE8E4] shadow-[0_18px_44px_rgba(11,35,65,0.14)] overflow-hidden animate-dropdown-in ${
            openUpward
              ? 'bottom-[calc(100%+8px)] origin-bottom'
              : 'top-[calc(100%+8px)] origin-top'
          }`}
        >
          {showSearch && (
            <div className="p-2.5 border-b border-[#EAE8E4] bg-[#FFF8F1]">
              <div className="relative flex items-center">
                <Search className="w-3.5 h-3.5 text-[#A04100] absolute left-3 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={filterText}
                  onChange={(e) => {
                    setFilterText(e.target.value);
                    setHighlightedIndex(0);
                  }}
                  placeholder="Search by stop name or locality..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-[#FFFFFF] border border-[#EAE8E4] text-[13px] font-medium text-[#0B2341] placeholder:text-[#44474E]/70 focus:outline-none focus:border-[#FC7728]"
                />
              </div>
            </div>
          )}

          <div
            className="overflow-y-auto p-1.5 space-y-0.5"
            style={{ maxHeight: `${menuListMaxHeight}px` }}
          >
            {filteredOptions.length === 0 ? (
              <div className="px-3 py-4 text-center text-[13px] text-[#44474E]">
                No matching stops found.
              </div>
            ) : (
              filteredOptions.map((option, idx) => {
                const isSelected = option.stopId === selectedOption?.stopId;
                const isHighlighted = idx === highlightedIndex;
                const optSecondary = [option.locality, option.district]
                  .filter(Boolean)
                  .join(', ');

                return (
                  <button
                    key={`${option.stopSequence}-${option.stopId}`}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => handleChoose(option)}
                    onMouseEnter={() => setHighlightedIndex(idx)}
                    className={`w-full text-left px-3 py-2.5 rounded-xl flex items-center justify-between gap-3 transition-colors duration-150 cursor-pointer ${
                      isSelected
                        ? isPickup
                          ? 'bg-[#E3F6EC]/75 text-[#0B2341]'
                          : 'bg-[#FFF4E5] text-[#0B2341]'
                        : isHighlighted
                        ? 'bg-[#FBF9F5]'
                        : 'hover:bg-[#FBF9F5]'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-[14px] sm:text-[15px] font-bold text-[#0B2341] truncate">
                        {option.stopName}
                      </p>
                      {optSecondary && (
                        <p className="text-[12px] sm:text-[13px] font-normal text-[#44474E] truncate">
                          {optSecondary}
                        </p>
                      )}
                    </div>

                    {isSelected && (
                      <Check
                        className={`w-4 h-4 shrink-0 ${
                          isPickup ? 'text-[#00522C]' : 'text-[#FC7728]'
                        }`}
                        strokeWidth={2.5}
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
