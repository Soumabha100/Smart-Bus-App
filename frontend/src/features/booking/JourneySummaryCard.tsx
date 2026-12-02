import { memo, useState, type FC } from 'react';
import { ArrowRight, CalendarDays, ChevronDown } from 'lucide-react';
import { computeArrivalDayOffset, formatInr } from '../results/journeyDate';
import type { BookingDraft } from './bookingDraft';
import passengerHeroImg from '../../assets/passengers_details_page-hero.webp';

interface JourneySummaryCardProps {
  draft: BookingDraft;
  onContinueToPayment: () => void;
}

export const DesktopJourneySummaryCard: FC<JourneySummaryCardProps> = memo(
  ({ draft, onContinueToPayment }) => {
    const { ticket, selectedSeats, origin, destination, journeyDateDisplay } = draft;
    const seatCount = selectedSeats.length;
    const unitPrice = selectedSeats[0]?.price ?? ticket.price;
    const totalFare = selectedSeats.reduce((sum, s) => sum + s.price, 0);
    const dayOffset = computeArrivalDayOffset(ticket.departureTime, ticket.duration);
    const unitOriginal =
      ticket.originalPrice && ticket.originalPrice > unitPrice ? ticket.originalPrice : null;
    const totalSavings = unitOriginal ? (unitOriginal - unitPrice) * seatCount : 0;

    return (
      <aside
        aria-label="Journey summary and booking bill"
        className="hidden lg:block lg:col-span-5 lg:sticky lg:top-20"
      >
        <div className="bg-surface rounded-2xl border border-[#E2E5E9] shadow-xs overflow-hidden">
          {/* Illustrated Kolkata Evening Bus Hero Header */}
          <div className="relative bg-[#09213E] text-white h-[168px] xl:h-[180px] overflow-hidden flex flex-col justify-start p-5">
            <img
              src={passengerHeroImg}
              alt="Kolkata heritage bus evening transit"
              width={1817}
              height={866}
              decoding="async"
              fetchPriority="high"
              className="absolute inset-0 w-full h-full object-cover object-right-bottom select-none pointer-events-none"
              draggable={false}
            />
            {/* Smooth left navy scrim so route typography stays high-contrast without covering the bus */}
            <div
              className="absolute inset-0 bg-gradient-to-r from-[#09213E]/95 via-[#09213E]/55 via-48% to-transparent pointer-events-none"
              aria-hidden="true"
            />

            <div className="relative z-10 max-w-[62%]">
              <span className="text-[11px] uppercase tracking-wider text-slate-300 font-semibold">
                Journey summary
              </span>
              <h2 className="text-2xl xl:text-[26px] font-extrabold tracking-tight text-white mt-0.5 leading-snug">
                {origin} → {destination}
              </h2>
              <p className="text-xs sm:text-sm text-slate-200 mt-1 font-medium">
                {journeyDateDisplay}
              </p>
            </div>
          </div>

          {/* Ticket Body */}
          <div className="p-5 space-y-4">
            <div>
              <h3 className="text-lg xl:text-xl font-extrabold text-brand leading-tight">
                {ticket.operator}
              </h3>
              <p className="text-xs text-ink-muted font-medium mt-0.5">
                {ticket.coachTypeLabel} • {ticket.busType}
              </p>
            </div>

            {/* Vertical Timeline */}
            <div className="relative pl-6 space-y-3">
              <div
                className="absolute left-[5px] top-2 bottom-2 w-0.5 bg-[#0B2341]"
                aria-hidden="true"
              />

              <div className="relative flex items-baseline">
                <div className="absolute -left-6 top-1 w-3 h-3 rounded-full bg-[#0B2341] border-2 border-white ring-2 ring-[#0B2341]" />
                <div className="flex flex-wrap items-baseline gap-2.5 text-sm">
                  <span className="font-extrabold text-brand text-base tabular-nums">
                    {ticket.departureTime}
                  </span>
                  <span className="text-slate-300" aria-hidden="true">
                    |
                  </span>
                  <span className="font-bold text-ink-strong">{ticket.originStation}</span>
                </div>
              </div>

              <div>
                <span className="inline-block bg-slate-100 text-slate-600 text-[11px] font-semibold px-2.5 py-0.5 rounded-full tabular-nums">
                  {ticket.duration}
                </span>
              </div>

              <div className="relative flex items-baseline">
                <div className="absolute -left-6 top-1 w-3 h-3 rounded-full bg-[#0B2341] border-2 border-white ring-2 ring-[#0B2341]" />
                <div className="flex flex-wrap items-baseline gap-2.5 text-sm">
                  <span className="font-extrabold text-brand text-base tabular-nums">
                    {ticket.arrivalTime}
                    {dayOffset > 0 && (
                      <span className="text-[11px] font-semibold text-ink-muted ml-1">
                        +{dayOffset} day
                      </span>
                    )}
                  </span>
                  <span className="text-slate-300" aria-hidden="true">
                    |
                  </span>
                  <span className="font-bold text-ink-strong">{ticket.destinationStation}</span>
                </div>
              </div>
            </div>

            {/* Selected Seat Chips */}
            <div className="flex items-center gap-3 pt-0.5 flex-wrap">
              <span className="text-xs sm:text-sm font-semibold text-ink-muted">Seats</span>
              <div className="flex flex-wrap items-center gap-2">
                {selectedSeats.map((seat) => (
                  <span
                    key={seat.id}
                    className="inline-flex items-center justify-center border border-[#93C5FD] bg-[#E0F0FE] text-[#00558F] font-bold px-2.5 py-0.5 rounded-md text-xs tabular-nums"
                  >
                    {seat.id}
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Perforated Ticket Divider with Notches */}
          <div className="relative">
            <span aria-hidden="true" className="checkout-notch-left border-r border-[#E2E5E9]" />
            <hr className="border-dashed border-slate-300 w-full" />
            <span aria-hidden="true" className="checkout-notch-right border-l border-[#E2E5E9]" />
          </div>

          {/* Pricing & Primary CTA */}
          <div className="p-5 pt-4 space-y-3">
            <div className="space-y-1">
              <div className="flex justify-between items-center text-sm font-medium text-ink">
                <span className="tabular-nums">
                  {seatCount} {seatCount === 1 ? 'seat' : 'seats'} × {formatInr(unitPrice)}
                </span>
                <span className="font-bold text-ink-strong text-base tabular-nums">
                  {formatInr(totalFare)}
                </span>
              </div>
              {totalSavings > 0 && (
                <div className="flex justify-between items-center text-xs font-semibold text-[#059669]">
                  <span>Instant discount</span>
                  <span className="tabular-nums">-{formatInr(totalSavings)}</span>
                </div>
              )}
            </div>

            <div className="bg-[#FEF1E2] rounded-xl px-3.5 py-2.5 flex justify-between items-center">
              <span className="text-base font-bold text-brand">Total fare</span>
              <span className="text-2xl font-extrabold text-brand tabular-nums">
                {formatInr(totalFare)}
              </span>
            </div>

            <button
              type="button"
              onClick={onContinueToPayment}
              className="w-full min-h-[46px] bg-[#FC7728] hover:bg-[#eb671b] active:scale-[0.99] transition duration-150 rounded-xl py-3 px-4 flex items-center justify-center gap-2 text-[#0B2341] font-extrabold text-[15px] shadow-xs cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#FC7728]"
            >
              <span>Continue to payment</span>
              <ArrowRight className="w-5 h-5 stroke-[2.5]" aria-hidden="true" />
            </button>
          </div>
        </div>
      </aside>
    );
  }
);

DesktopJourneySummaryCard.displayName = 'DesktopJourneySummaryCard';

export const MobileCollapsibleSummary: FC<{ draft: BookingDraft }> = memo(({ draft }) => {
  const [expanded, setExpanded] = useState(false);
  const { ticket, selectedSeats, origin, destination, journeyDateDisplay } = draft;
  const seatCount = selectedSeats.length;
  const unitPrice = selectedSeats[0]?.price ?? ticket.price;
  const totalFare = selectedSeats.reduce((sum, s) => sum + s.price, 0);
  const dayOffset = computeArrivalDayOffset(ticket.departureTime, ticket.duration);
  const seatNames = selectedSeats.map((s) => s.id).join(', ');

  return (
    <section
      className="lg:hidden bg-surface rounded-2xl border border-[#E2E5E9] shadow-xs overflow-hidden"
      aria-label="Trip summary"
    >
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls="mobile-journey-summary-panel"
        onClick={() => setExpanded((prev) => !prev)}
        className="w-full px-4 py-3 flex items-center justify-between gap-3 bg-surface text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-[#FFF4E5] text-[#FC7728] flex items-center justify-center shrink-0">
            <CalendarDays className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-sm font-bold text-brand truncate">
                {origin} → {destination}
              </span>
              <span className="text-[11px] px-1.5 py-0.5 rounded bg-[#EAF3FF] text-[#1E64C8] font-semibold tabular-nums">
                {seatCount} {seatCount === 1 ? 'Seat' : 'Seats'} ({seatNames})
              </span>
            </div>
            <p className="text-[11px] text-ink-muted font-medium mt-0.5 tabular-nums">
              {journeyDateDisplay} • {ticket.departureTime}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span className="text-sm font-extrabold text-brand tabular-nums">
            {formatInr(totalFare)}
          </span>
          <ChevronDown
            className={`w-4 h-4 text-ink-muted transition-transform duration-200 ${
              expanded ? 'rotate-180' : ''
            }`}
            aria-hidden="true"
          />
        </div>
      </button>

      {expanded && (
        <div id="mobile-journey-summary-panel" className="border-t border-dashed border-slate-200">
          <div className="relative bg-[#09213E] text-white h-[142px] p-4 flex flex-col justify-start overflow-hidden">
            <img
              src={passengerHeroImg}
              alt="Kolkata heritage bus evening transit"
              width={1817}
              height={866}
              decoding="async"
              className="absolute inset-0 w-full h-full object-cover object-right-bottom select-none pointer-events-none"
              draggable={false}
            />
            <div
              className="absolute inset-0 bg-gradient-to-r from-[#09213E]/95 via-[#09213E]/55 via-50% to-transparent pointer-events-none"
              aria-hidden="true"
            />
            <div className="relative z-10 max-w-[65%]">
              <span className="text-[10px] tracking-wider uppercase text-blue-200 font-semibold">
                Journey summary
              </span>
              <h2 className="text-lg font-bold tracking-tight mt-0.5">
                {origin} → {destination}
              </h2>
              <p className="text-[11px] text-slate-200">{journeyDateDisplay}</p>
            </div>
          </div>

          <div className="p-4 bg-surface space-y-4">
            <div className="flex justify-between items-start gap-2">
              <div>
                <h3 className="font-bold text-base text-brand">{ticket.operator}</h3>
                <p className="text-xs text-ink-muted">{ticket.coachTypeLabel}</p>
              </div>
              <div className="flex flex-wrap gap-1 justify-end">
                {selectedSeats.map((s) => (
                  <span
                    key={s.id}
                    className="px-2 py-0.5 text-xs font-semibold rounded bg-[#EAF3FF] text-[#1E64C8] border border-blue-200 tabular-nums"
                  >
                    {s.id}
                  </span>
                ))}
              </div>
            </div>

            <div className="relative pl-5 space-y-3">
              <div
                className="absolute left-[4px] top-1.5 bottom-1.5 w-0.5 bg-slate-200"
                aria-hidden="true"
              />
              <div className="relative">
                <span className="absolute -left-5 top-1 w-2.5 h-2.5 rounded-full bg-[#0B2341] ring-2 ring-white" />
                <div className="flex items-baseline gap-2">
                  <span className="text-xs font-bold text-brand tabular-nums">
                    {ticket.departureTime}
                  </span>
                  <span className="text-xs text-ink font-medium">{ticket.originStation}</span>
                </div>
                <p className="text-[10px] text-ink-muted">Pickup</p>
              </div>

              <div className="pl-1">
                <span className="inline-block text-[10px] text-slate-600 bg-slate-100 px-2 py-0.5 rounded-full font-medium tabular-nums">
                  {ticket.duration}
                </span>
              </div>

              <div className="relative">
                <span className="absolute -left-5 top-1 w-2.5 h-2.5 rounded-full bg-[#0B2341] ring-2 ring-white" />
                <div className="flex items-baseline gap-2">
                  <span className="text-xs font-bold text-brand tabular-nums">
                    {ticket.arrivalTime}
                    {dayOffset > 0 && ` (+${dayOffset}d)`}
                  </span>
                  <span className="text-xs text-ink font-medium">{ticket.destinationStation}</span>
                </div>
                <p className="text-[10px] text-ink-muted">Drop-off</p>
              </div>
            </div>

            <div className="relative pt-3 border-t border-dashed border-slate-200 flex justify-between items-center text-xs font-medium text-ink-muted">
              <span className="tabular-nums">
                {seatCount} {seatCount === 1 ? 'seat' : 'seats'} × {formatInr(unitPrice)}
              </span>
              <span className="font-bold text-brand text-sm tabular-nums">
                {formatInr(totalFare)}
              </span>
            </div>
          </div>
        </div>
      )}
    </section>
  );
});

MobileCollapsibleSummary.displayName = 'MobileCollapsibleSummary';
