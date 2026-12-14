import { useState } from 'react'
import type { CustomFieldDefinition } from '../../../types/admin'
import type { ResolverEditorProps } from '../resolutionTypes'

export function CustomFieldResolver({ detail, draft, onChange }: ResolverEditorProps) {
  const defs = (detail.extra.customFieldDefinitions ?? []) as CustomFieldDefinition[]
  const initialValues = (detail.extra.customFieldValues ?? {}) as Record<string, unknown>

  const [values, setValues] = useState<Record<string, unknown>>(() => ({
    ...initialValues,
    ...(draft.payload.customFields ?? {}),
  }))

  const handleFieldChange = (fieldKey: string, nextVal: unknown) => {
    const updated = { ...values, [fieldKey]: nextVal }
    setValues(updated)

    const missingRequired = defs.filter((d) => {
      if (!d.requiredOnEntry) return false
      const v = updated[d.fieldKey]
      if (d.fieldType === 'BOOLEAN') return v === null || v === undefined
      if (d.fieldType === 'INTEGER' || d.fieldType === 'DECIMAL') {
        return v === null || v === undefined || String(v).trim() === ''
      }
      return v === null || v === undefined || String(v).trim() === ''
    })

    onChange({
      ...draft,
      mode: 'resolve',
      actionType: 'SAVE_CUSTOM_FIELDS',
      payload: {
        ...draft.payload,
        actionType: 'SAVE_CUSTOM_FIELDS',
        expectedRevision: detail.revision,
        customFields: updated,
      },
      changes: defs.map((d) => ({
        field: d.label,
        before: initialValues[d.fieldKey] === undefined || initialValues[d.fieldKey] === null ? 'Missing' : String(initialValues[d.fieldKey]),
        after: updated[d.fieldKey] === undefined || updated[d.fieldKey] === null || updated[d.fieldKey] === '' ? '—' : String(updated[d.fieldKey]),
        changeType: initialValues[d.fieldKey] == null ? 'Added' : 'Modified',
      })),
      affectedRelationships: [
        `Persists typed values under admin_ops for ${String(detail.extra.entityType ?? detail.targetResource)} (${detail.recordId}).`,
        'Preserves valid numeric 0 and boolean false values faithfully.',
      ],
      validationError:
        missingRequired.length > 0
          ? `Complete all required custom fields (${missingRequired.map((m) => m.label).join(', ')}).`
          : null,
      isDirty: true,
    })
  }

  if (defs.length === 0) {
    return (
      <div className="rounded-xl border border-[#E5E3DF] bg-[#FBF9F5] p-6 text-center text-[13.5px] text-[#44474E]">
        No active custom field definitions found for this entity type. Status: Not Applicable.
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {defs.map((def) => {
        const val = values[def.fieldKey]
        return (
          <div key={def.id} className="rounded-xl border border-[#E5E3DF] bg-[#FBF9F5] p-4 space-y-1.5">
            <label className="flex items-center gap-1.5 text-[13px] font-bold text-[#000D21]">
              <span>{def.label}</span>
              {def.requiredOnEntry && <span className="text-[#BA1A1A]">*</span>}
              <span className="ml-auto font-mono text-[11px] font-normal text-[#44474E]">
                {def.fieldType}
              </span>
            </label>
            {def.helpText && <p className="text-[12px] text-[#44474E]">{def.helpText}</p>}

            {def.fieldType === 'BOOLEAN' ? (
              <div className="flex items-center gap-4 pt-1 text-[13px]">
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="radio"
                    name={`cf-${def.fieldKey}`}
                    checked={val === true}
                    onChange={() => handleFieldChange(def.fieldKey, true)}
                  />
                  True
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="radio"
                    name={`cf-${def.fieldKey}`}
                    checked={val === false}
                    onChange={() => handleFieldChange(def.fieldKey, false)}
                  />
                  False
                </label>
              </div>
            ) : def.fieldType === 'SELECT' ? (
              <select
                value={val != null ? String(val) : ''}
                onChange={(e) => handleFieldChange(def.fieldKey, e.target.value)}
                className="h-10 w-full rounded-lg border border-[#DEDCD7] bg-white px-3 text-[13px]"
              >
                <option value="">Select value...</option>
                {def.options.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            ) : def.fieldType === 'NOTES' ? (
              <textarea
                rows={3}
                value={val != null ? String(val) : ''}
                onChange={(e) => handleFieldChange(def.fieldKey, e.target.value)}
                className="w-full rounded-lg border border-[#DEDCD7] bg-white p-2.5 text-[13px]"
              />
            ) : (
              <input
                type={
                  def.fieldType === 'INTEGER' || def.fieldType === 'DECIMAL'
                    ? 'number'
                    : def.fieldType === 'DATE'
                      ? 'date'
                      : 'text'
                }
                step={def.fieldType === 'DECIMAL' ? 'any' : undefined}
                value={val !== null && val !== undefined ? String(val) : ''}
                onChange={(e) => handleFieldChange(def.fieldKey, e.target.value)}
                className="h-10 w-full rounded-lg border border-[#DEDCD7] bg-white px-3 text-[13px]"
              />
            )}
          </div>
        )
      })}
    </div>
  )
}
