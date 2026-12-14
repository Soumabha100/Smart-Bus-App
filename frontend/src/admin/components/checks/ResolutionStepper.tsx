import { motion, useReducedMotion } from 'framer-motion'
import { Check } from 'lucide-react'
import { INTEGRITY_SPRING } from './integrityMotion'

export type ResolutionStepIndex = 1 | 2 | 3

interface ResolutionStepperProps {
  currentStep: ResolutionStepIndex
  onSelectStep: (step: ResolutionStepIndex) => void
  canNavigateToStep: (step: ResolutionStepIndex) => boolean
}

const STEPS: Array<{ step: ResolutionStepIndex; label: string; sub: string }> = [
  { step: 1, label: 'Review Issue', sub: 'Inspect record & impact' },
  { step: 2, label: 'Edit & Resolve', sub: 'Prepare fix or decision' },
  { step: 3, label: 'Confirm Changes', sub: 'Before & after preview' },
]

export function ResolutionStepper({
  currentStep,
  onSelectStep,
  canNavigateToStep,
}: ResolutionStepperProps) {
  const prefersReduced = useReducedMotion()

  return (
    <nav aria-label="Resolution steps" className="grid grid-cols-3 gap-2">
      {STEPS.map((item) => {
        const isCurrent = item.step === currentStep
        const isComplete = item.step < currentStep
        const enabled = canNavigateToStep(item.step)

        return (
          <button
            key={item.step}
            type="button"
            disabled={!enabled}
            onClick={() => enabled && onSelectStep(item.step)}
            className={`relative flex items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition-colors ${
              isCurrent
                ? 'border-[#0B2341] bg-[#0B2341]/5 text-[#000D21]'
                : isComplete
                  ? 'border-[#00522C]/25 bg-[#00522C]/5 text-[#00522C]'
                  : 'border-[#E5E3DF] bg-white text-[#44474E] disabled:opacity-55'
            }`}
          >
            {isCurrent && (
              <motion.span
                layoutId={prefersReduced ? undefined : 'resolution-step-indicator'}
                transition={INTEGRITY_SPRING}
                className="pointer-events-none absolute inset-x-3 bottom-0 h-[2.5px] rounded-full bg-[#0B2341]"
              />
            )}
            <span
              className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11.5px] font-bold ${
                isCurrent
                  ? 'bg-[#0B2341] text-white'
                  : isComplete
                    ? 'bg-[#00522C] text-white'
                    : 'bg-[#F5F3EF] text-[#44474E]'
              }`}
            >
              {isComplete ? <Check className="h-3.5 w-3.5" /> : item.step}
            </span>
            <div className="min-w-0">
              <div className="text-[12.5px] font-bold truncate">{item.label}</div>
              <div className="hidden sm:block text-[11px] opacity-80 truncate">{item.sub}</div>
            </div>
          </button>
        )
      })}
    </nav>
  )
}
