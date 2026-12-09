import { memo, type FC, type ReactNode } from 'react';
import { Check } from 'lucide-react';

export type CheckoutStepId = 'seats' | 'destination' | 'passengers' | 'payment';

interface StepDefinition {
  id: CheckoutStepId;
  stepNum: number;
  label: string;
  mobileLabel: string;
}

const CHECKOUT_STEPS: StepDefinition[] = [
  {
    id: 'seats',
    stepNum: 1,
    label: 'Seats',
    mobileLabel: 'Seats',
  },
  {
    id: 'destination',
    stepNum: 2,
    label: 'Stops',
    mobileLabel: 'Stops',
  },
  {
    id: 'passengers',
    stepNum: 3,
    label: 'Passengers',
    mobileLabel: 'Passengers',
  },
  {
    id: 'payment',
    stepNum: 4,
    label: 'Payment',
    mobileLabel: 'Pay',
  },
];

export interface CheckoutStepperProps {
  currentStep: CheckoutStepId;
  completedSteps?: CheckoutStepId[];
  clickableSteps?: CheckoutStepId[];
  onStepSelect?: (step: CheckoutStepId) => void;
  /** 'inline' embeds in modal headers; 'minimal' renders restrained monochrome navy steps; 'card' renders bar below Navbar. */
  variant?: 'card' | 'inline' | 'minimal';
  rightSlot?: ReactNode;
  className?: string;
}

/**
 * Clean, state-driven checkout progression indicator aligned with One Go Bus's
 * light-mode typography and subtle palette (no heavy gradients or dark capsules).
 */
export const CheckoutStepper: FC<CheckoutStepperProps> = memo(
  ({
    currentStep,
    completedSteps,
    clickableSteps,
    onStepSelect,
    variant = 'card',
    rightSlot,
    className = '',
  }) => {
    const activeIndex = CHECKOUT_STEPS.findIndex((s) => s.id === currentStep);
    const derivedCompleted = new Set<CheckoutStepId>(
      completedSteps ??
        CHECKOUT_STEPS.slice(0, Math.max(0, activeIndex)).map((s) => s.id)
    );

    const isMinimal = variant === 'minimal';

    const stepList = isMinimal ? (
      <nav aria-label="Checkout progress" className="flex items-center justify-center">
        <ol className="flex items-center justify-center gap-2 sm:gap-3">
          {CHECKOUT_STEPS.map((step, index) => {
            const isActive = step.id === currentStep;
            const isCompleted = !isActive && derivedCompleted.has(step.id);
            const isClickable =
              Boolean(onStepSelect) &&
              (isCompleted || Boolean(clickableSteps?.includes(step.id)));

            const content = (
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                {isCompleted && (
                  <span className="w-4 h-4 rounded-full bg-[#EFF3F7] text-[#0B2341] inline-flex items-center justify-center shrink-0">
                    <Check className="w-2.5 h-2.5 stroke-[2.75]" aria-hidden="true" />
                  </span>
                )}
                <span
                  className={`text-[13px] tracking-tight ${
                    isActive
                      ? 'font-semibold text-[#0B2341] underline decoration-[#0B2341] decoration-2 underline-offset-[6px]'
                      : isCompleted
                      ? 'font-medium text-[#142338]'
                      : 'font-normal text-[#526174]/80'
                  }`}
                >
                  {step.label}
                </span>
              </span>
            );

            return (
              <li key={step.id} className="flex items-center gap-2 sm:gap-3 shrink-0">
                {isClickable ? (
                  <button
                    type="button"
                    onClick={() => onStepSelect?.(step.id)}
                    className="py-1 rounded-md hover:text-[#0B2341] transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2341]"
                    title={`Return to ${step.label}`}
                  >
                    {content}
                  </button>
                ) : (
                  <div aria-current={isActive ? 'step' : undefined} className="py-1">
                    {content}
                  </div>
                )}

                {index < CHECKOUT_STEPS.length - 1 && (
                  <span aria-hidden="true" className="text-xs text-[#C4C9D0] select-none">
                    →
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      </nav>
    ) : (
      <nav aria-label="Checkout progress" className="flex items-center justify-center">
        <ol className="flex items-center justify-center gap-1.5 sm:gap-2.5">
          {CHECKOUT_STEPS.map((step, index) => {
            const isActive = step.id === currentStep;
            const isCompleted = !isActive && derivedCompleted.has(step.id);
            const isClickable =
              Boolean(onStepSelect) &&
              (isCompleted || Boolean(clickableSteps?.includes(step.id)));

            const connectorPassed = index < activeIndex;

            const inner = (
              <>
                <span
                  className={`w-4 h-4 sm:w-5 sm:h-5 rounded-full flex items-center justify-center text-[10px] sm:text-[11px] font-bold shrink-0 transition-colors ${
                    isActive
                      ? 'bg-[#FC7728] text-white'
                      : isCompleted
                      ? 'bg-[#ECFDF5] border border-[#A7F3D0] text-[#059669]'
                      : 'bg-white border border-[#CBD5E1] text-[#64748B]'
                  }`}
                >
                  {isCompleted ? (
                    <Check className="w-2.5 h-2.5 sm:w-3 sm:h-3 stroke-[2.75]" aria-hidden="true" />
                  ) : (
                    step.stepNum
                  )}
                </span>

                <span className="font-sans tracking-tight whitespace-nowrap">
                  <span className="sm:hidden text-[11px]">{step.mobileLabel}</span>
                  <span className="hidden sm:inline text-[13px]">{step.label}</span>
                </span>
              </>
            );

            return (
              <li key={step.id} className="flex items-center shrink-0">
                {isClickable ? (
                  <button
                    type="button"
                    onClick={() => onStepSelect?.(step.id)}
                    className="inline-flex items-center gap-1 sm:gap-1.5 px-1.5 sm:px-2.5 py-0.5 sm:py-1 rounded-full text-[#0B2341] font-semibold hover:bg-[#F5F3EF] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FC7728]"
                    title={`Return to ${step.label}`}
                  >
                    {inner}
                  </button>
                ) : (
                  <div
                    aria-current={isActive ? 'step' : undefined}
                    className={`inline-flex items-center gap-1 sm:gap-1.5 rounded-full transition-colors ${
                      isActive
                        ? 'bg-[#FFF5EC] border border-[#FC7728]/35 px-2 sm:px-3 py-0.5 sm:py-1 text-[#0B2341] font-bold'
                        : 'px-1 sm:px-1.5 py-0.5 sm:py-1 text-[#64748B] font-medium'
                    }`}
                  >
                    {inner}
                  </div>
                )}

                {index < CHECKOUT_STEPS.length - 1 && (
                  <span
                    aria-hidden="true"
                    className={`h-[1.5px] w-2 sm:w-8 rounded-full mx-0.5 sm:mx-1.5 transition-colors ${
                      connectorPassed ? 'bg-[#A7F3D0]' : 'bg-[#E2E5E9]'
                    }`}
                  />
                )}
              </li>
            );
          })}
        </ol>
      </nav>
    );

    if (variant === 'inline' || variant === 'minimal') {
      return <div className={className}>{stepList}</div>;
    }

    return (
      <div
        className={`w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-2.5 sm:pt-3 pb-0 ${className}`}
      >
        <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] items-center gap-3">
          <div className="hidden md:block" aria-hidden="true" />

          <div className="justify-self-center w-auto max-w-full rounded-full bg-white border border-[#EAE8E4] shadow-[0_2px_10px_rgba(11,35,65,0.04)] px-3 sm:px-5 py-1.5">
            {stepList}
          </div>

          <div className="hidden md:flex md:justify-self-end items-center justify-end">
            {rightSlot}
          </div>
        </div>
      </div>
    );
  }
);

CheckoutStepper.displayName = 'CheckoutStepper';
