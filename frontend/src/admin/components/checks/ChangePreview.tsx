import { ArrowRight, CheckCircle2, Info } from 'lucide-react'
import type { ResolutionDraft } from './resolutionTypes'

interface ChangePreviewProps {
  draft: ResolutionDraft
  reason: string
  onReasonChange: (reason: string) => void
  requireReason: boolean
}

function ChangeTypeBadge({ type }: { type: string }) {
  if (type === 'Added') {
    return (
      <span className="inline-flex rounded-full bg-[#00522C]/10 px-2 py-0.5 text-[11px] font-bold text-[#00522C]">
        Added
      </span>
    )
  }
  if (type === 'Removed') {
    return (
      <span className="inline-flex rounded-full bg-[#BA1A1A]/10 px-2 py-0.5 text-[11px] font-bold text-[#BA1A1A]">
        Removed
      </span>
    )
  }
  if (type === 'Verified Exception') {
    return (
      <span className="inline-flex rounded-full bg-[#0B2341]/10 px-2 py-0.5 text-[11px] font-bold text-[#0B2341]">
        Verified Exception
      </span>
    )
  }
  return (
    <span className="inline-flex rounded-full bg-[#FC7728]/15 px-2 py-0.5 text-[11px] font-bold text-[#A04100]">
      Modified
    </span>
  )
}

export function ChangePreview({
  draft,
  reason,
  onReasonChange,
  requireReason,
}: ChangePreviewProps) {
  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-[#0B2341]/15 bg-[#FBF9F5] p-4 flex items-start gap-3">
        <Info className="h-4 w-4 text-[#0B2341] mt-0.5 shrink-0" />
        <div className="text-[13px] text-[#44474E] leading-relaxed">
          <strong className="text-[#000D21]">No database changes have been written yet.</strong> Review
          the exact Before and After delta below. When you click{' '}
          <span className="font-semibold text-[#000D21]">Confirm &amp; Save</span>, Spring Boot will
          execute the change inside an atomic transaction, log an audit entry, and re-run the
          integrity check against live PostgreSQL data.
        </div>
      </div>

      {/* Structured Before / After Comparison Table */}
      <div className="overflow-hidden rounded-xl border border-[#E5E3DF] bg-white">
        <div className="border-b border-[#EFECE7] bg-[#F5F3EF] px-4 py-2.5 text-[12px] font-bold uppercase tracking-wider text-[#000D21]">
          Before &amp; After Field Comparison ({draft.actionType})
        </div>
        {draft.changes.length === 0 ? (
          <div className="px-4 py-6 text-[13px] text-[#44474E]">
            No field delta prepared. Return to Step 2 to choose an action or enter values.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-[13px]">
              <thead className="border-b border-[#EFECE7] bg-[#FBF9F5] text-[11.5px] font-bold uppercase tracking-wider text-[#44474E]">
                <tr>
                  <th className="px-4 py-2.5">Field / Attribute</th>
                  <th className="px-4 py-2.5">Current Database Value</th>
                  <th className="px-4 py-2.5 w-8" />
                  <th className="px-4 py-2.5">Proposed Value</th>
                  <th className="px-4 py-2.5 whitespace-nowrap">Change Type</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE7]">
                {draft.changes.map((c, idx) => (
                  <tr key={`${c.field}-${idx}`}>
                    <td className="px-4 py-3 font-semibold text-[#000D21] whitespace-nowrap">
                      {c.field}
                    </td>
                    <td className="px-4 py-3 text-[#44474E] break-all font-mono text-[12px]">
                      {c.before || '—'}
                    </td>
                    <td className="px-2 py-3 text-[#44474E]">
                      <ArrowRight className="h-3.5 w-3.5" />
                    </td>
                    <td className="px-4 py-3 font-semibold text-[#0B2341] break-all font-mono text-[12px]">
                      {c.after || '—'}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <ChangeTypeBadge type={c.changeType} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Affected Relationships */}
      {draft.affectedRelationships.length > 0 && (
        <div className="rounded-xl border border-[#E5E3DF] bg-white p-4 space-y-2">
          <h4 className="text-[12px] font-bold uppercase tracking-wider text-[#0B2341]">
            Affected Relationships &amp; Safeguards
          </h4>
          <ul className="space-y-1.5 text-[13px] text-[#44474E]">
            {draft.affectedRelationships.map((rel, i) => (
              <li key={i} className="flex items-start gap-2">
                <CheckCircle2 className="h-4 w-4 text-[#00522C] mt-0.5 shrink-0" />
                <span>{rel}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Administrator Audit Note */}
      <div className="space-y-1.5">
        <label
          htmlFor="resolution-audit-reason"
          className="block text-[13px] font-semibold text-[#000D21]"
        >
          Administrator Resolution Note {requireReason ? <span className="text-[#BA1A1A]">*</span> : '(Recommended for audit trail)'}
        </label>
        <textarea
          id="resolution-audit-reason"
          rows={3}
          value={reason}
          onChange={(e) => onReasonChange(e.target.value)}
          placeholder="Document evidence or verification source (logged in Integrity Resolution History and Activity Logs)..."
          className="w-full rounded-xl border border-[#DEDCD7] bg-[#FBF9F5] p-3 text-[13.5px] text-[#000D21] placeholder:text-[#44474E]/60 focus:border-[#0B2341] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0B2341]/12"
        />
        {requireReason && reason.trim().length < 5 && (
          <p className="text-[12px] font-medium text-[#BA1A1A]">
            Please provide a justification of at least 5 characters for recording this exception or action.
          </p>
        )}
      </div>
    </div>
  )
}
