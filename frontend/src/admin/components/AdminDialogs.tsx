import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, Eye, EyeOff, Lock, RefreshCw, ShieldAlert, Trash2, X } from 'lucide-react'
import { adminApi, AdminApiError } from '../api/adminApi'
import type { CatalogResourceId, DeleteImpactResponse } from '../types/admin'

export function ReauthDeleteModal({
  open,
  resource,
  targetKey,
  onClose,
  onDeleted,
}: {
  open: boolean
  resource: CatalogResourceId
  targetKey: string
  onClose: () => void
  onDeleted: () => void
}) {
  if (!open) return null
  return (
    <ReauthDeleteModalInner
      key={`${resource}:${targetKey}`}
      resource={resource}
      targetKey={targetKey}
      onClose={onClose}
      onDeleted={onDeleted}
    />
  )
}

function ReauthDeleteModalInner({
  resource,
  targetKey,
  onClose,
  onDeleted,
}: {
  resource: CatalogResourceId
  targetKey: string
  onClose: () => void
  onDeleted: () => void
}) {
  const [impact, setImpact] = useState<DeleteImpactResponse | null>(null)
  const [loadingImpact, setLoadingImpact] = useState(true)
  const [impactError, setImpactError] = useState<string | null>(null)
  const [password, setPassword] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const cancelBtnRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    let active = true
    adminApi
      .deleteImpact(resource, targetKey)
      .then((res) => {
        if (active) setImpact(res)
      })
      .catch((err) => {
        if (active) setImpactError(err instanceof Error ? err.message : 'Unable to analyze dependencies.')
      })
      .finally(() => {
        if (active) setLoadingImpact(false)
      })
    return () => {
      active = false
    }
  }, [resource, targetKey])

  useEffect(() => {
    const t = window.setTimeout(() => cancelBtnRef.current?.focus(), 30)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.clearTimeout(t)
      window.removeEventListener('keydown', onKey)
    }
  }, [submitting, onClose])

  const handleConfirmDelete = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!impact?.eligibleForDelete || !password) return
    setSubmitting(true)
    setSubmitError(null)
    try {
      const reauth = await adminApi.reauth(password, `DELETE:${resource}`, targetKey)
      await adminApi.deleteRecord(resource, targetKey, reauth.reauthToken, impact.revision)
      onDeleted()
    } catch (err) {
      if (err instanceof AdminApiError) {
        setSubmitError(err.message)
      } else {
        setSubmitError('Failed to verify password or delete record.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B2341]/55 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-modal-title"
    >
      <div className="w-full max-w-lg rounded-2xl bg-white border border-[#C4C6CE] shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#EAE8E4] bg-[#FBF9F5]">
          <div className="flex items-center gap-2.5 text-[#BA1A1A]">
            <ShieldAlert className="w-5 h-5" />
            <h2 id="delete-modal-title" className="text-[16px] font-bold text-[#000D21]">
              Confirm Permanent Deletion
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="p-1.5 rounded-lg text-[#44474E] hover:bg-[#EAE8E4] focus:outline-2 focus:outline-[#0B2341]"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {loadingImpact && (
            <div className="text-sm text-[#44474E] py-4">Analyzing foreign keys and downstream impact…</div>
          )}

          {impactError && (
            <div className="rounded-xl bg-[#FFDAD6] border border-[#BA1A1A]/30 p-3 text-sm text-[#93000A]">
              {impactError}
            </div>
          )}

          {impact && !loadingImpact && (
            <>
              <div className="rounded-xl bg-[#F5F3EF] border border-[#E4E2DE] p-3.5 text-sm">
                <div className="text-xs font-semibold uppercase tracking-wider text-[#44474E]">
                  Target ({impact.resource})
                </div>
                <div className="font-bold text-[#000D21] mt-0.5">{impact.displayName}</div>
                <div className="text-xs text-[#44474E] font-mono mt-0.5">Key: {impact.key}</div>
              </div>

              {!impact.eligibleForDelete && (
                <div className="rounded-xl bg-[#FFDAD6] border border-[#BA1A1A]/40 p-3.5 text-sm text-[#93000A] flex gap-2.5">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold">Deletion blocked by dependent records</div>
                    <p className="mt-1">{impact.blockReason}</p>
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-[#44474E]">
                  Dependency &amp; Cascade Breakdown
                </div>
                {impact.impacts.length === 0 ? (
                  <p className="text-sm text-[#44474E]">No child rows affected.</p>
                ) : (
                  <ul className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                    {impact.impacts.map((item, idx) => (
                      <li
                        key={`${item.table}-${idx}`}
                        className="flex items-start justify-between gap-3 rounded-lg border border-[#EAE8E4] px-3 py-2 text-xs"
                      >
                        <div>
                          <span className="font-mono font-semibold text-[#0B2341]">{item.table}</span>
                          <p className="text-[#44474E] mt-0.5">{item.description}</p>
                        </div>
                        <span
                          className={`shrink-0 font-bold px-2 py-0.5 rounded ${
                            item.effect === 'BLOCKS'
                              ? 'bg-[#FFDAD6] text-[#93000A]'
                              : item.effect === 'CASCADES'
                                ? 'bg-[#FFDBCB] text-[#341000]'
                                : 'bg-[#F5F3EF] text-[#44474E]'
                          }`}
                        >
                          {item.count} {item.effect}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {impact.eligibleForDelete && (
                <form onSubmit={handleConfirmDelete} className="space-y-3 pt-2 border-t border-[#EAE8E4]">
                  <label className="block text-xs font-semibold text-[#000D21]">
                    Enter your admin password to authorize deletion
                  </label>
                  <div className="relative">
                    <input
                      type={showPw ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      autoComplete="current-password"
                      placeholder="Current administrator password"
                      className="w-full rounded-xl border border-[#C4C6CE] px-3.5 py-2.5 pr-10 text-sm focus:border-[#0B2341] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPw((v) => !v)}
                      className="absolute right-2.5 top-2.5 text-[#44474E] hover:text-[#000D21]"
                      aria-label={showPw ? 'Hide password' : 'Show password'}
                    >
                      {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>

                  {submitError && (
                    <p className="text-xs font-medium text-[#BA1A1A]">{submitError}</p>
                  )}

                  <div className="flex items-center justify-end gap-2.5 pt-2">
                    <button
                      ref={cancelBtnRef}
                      type="button"
                      onClick={onClose}
                      disabled={submitting}
                      className="px-4 py-2 rounded-xl border border-[#C4C6CE] text-sm font-semibold text-[#0B2341] hover:bg-[#F5F3EF]"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={submitting || !password}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#BA1A1A] text-white text-sm font-semibold hover:bg-[#93000A] disabled:opacity-50"
                    >
                      <Trash2 className="w-4 h-4" />
                      {submitting ? 'Deleting…' : 'Delete Record'}
                    </button>
                  </div>
                </form>
              )}

              {!impact.eligibleForDelete && (
                <div className="flex justify-end pt-2">
                  <button
                    ref={cancelBtnRef}
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 rounded-xl bg-[#0B2341] text-white text-sm font-semibold hover:bg-[#000D21]"
                  >
                    Close
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}

export function ConflictResolveModal({
  open,
  message,
  currentRevision,
  currentState,
  onReloadServer,
  onClose,
}: {
  open: boolean
  message: string
  currentRevision?: number
  currentState?: Record<string, unknown>
  onReloadServer: () => void
  onClose: () => void
}) {
  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B2341]/55 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="conflict-modal-title"
    >
      <div className="w-full max-w-xl rounded-2xl bg-white border border-[#C4C6CE] shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#EAE8E4] bg-[#FFDBCB]/45">
          <div className="flex items-center gap-2 text-[#A04100]">
            <AlertTriangle className="w-5 h-5" />
            <h2 id="conflict-modal-title" className="text-[16px] font-bold text-[#000D21]">
              Concurrent Edit Detected (HTTP 409)
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#44474E] hover:bg-[#EAE8E4]"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4 text-sm">
          <p className="text-[#000D21]">{message}</p>
          {currentRevision !== undefined && (
            <div className="text-xs font-semibold text-[#44474E]">
              Latest server revision: <span className="font-mono text-[#0B2341]">v{currentRevision}</span>
            </div>
          )}
          {currentState && (
            <div className="rounded-xl bg-[#F5F3EF] border border-[#E4E2DE] p-3 max-h-60 overflow-auto">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#44474E] mb-1.5">
                Current Saved Record on PostgreSQL
              </div>
              <pre className="text-xs font-mono text-[#000D21] whitespace-pre-wrap break-all">
                {JSON.stringify(currentState, null, 2)}
              </pre>
            </div>
          )}
          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-[#C4C6CE] text-sm font-semibold text-[#44474E] hover:bg-[#F5F3EF]"
            >
              Keep Reviewing Local Input
            </button>
            <button
              type="button"
              onClick={onReloadServer}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B2341] text-white text-sm font-semibold hover:bg-[#000D21]"
            >
              <RefreshCw className="w-4 h-4" />
              Reload Latest Record
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

export function ReauthPasswordModal({
  open,
  title,
  description,
  actionScope,
  targetKey,
  onVerified,
  onClose,
}: {
  open: boolean
  title: string
  description: string
  actionScope: string
  targetKey: string
  onVerified: (reauthToken: string) => void
  onClose: () => void
}) {
  if (!open) return null
  return (
    <ReauthPasswordModalInner
      key={`${actionScope}:${targetKey}`}
      title={title}
      description={description}
      actionScope={actionScope}
      targetKey={targetKey}
      onVerified={onVerified}
      onClose={onClose}
    />
  )
}

function ReauthPasswordModalInner({
  title,
  description,
  actionScope,
  targetKey,
  onVerified,
  onClose,
}: {
  title: string
  description: string
  actionScope: string
  targetKey: string
  onVerified: (reauthToken: string) => void
  onClose: () => void
}) {
  const [password, setPassword] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [loading, setLoading] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setErr(null)
    try {
      const res = await adminApi.reauth(password, actionScope, targetKey)
      onVerified(res.reauthToken)
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Password verification failed.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B2341]/55 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md rounded-2xl bg-white border border-[#C4C6CE] shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#EAE8E4] bg-[#FBF9F5]">
          <div className="flex items-center gap-2 text-[#0B2341]">
            <Lock className="w-4 h-4" />
            <h2 className="text-[15px] font-bold">{title}</h2>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-[#44474E] hover:bg-[#EAE8E4] rounded-lg">
            <X className="w-4 h-4" />
          </button>
        </div>
        <form onSubmit={submit} className="p-5 space-y-4 text-sm">
          <p className="text-[#44474E]">{description}</p>
          <div className="relative">
            <input
              type={showPw ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoFocus
              placeholder="Confirm Owner password"
              className="w-full rounded-xl border border-[#C4C6CE] px-3.5 py-2.5 pr-10 text-sm focus:border-[#0B2341] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowPw((v) => !v)}
              className="absolute right-2.5 top-2.5 text-[#44474E]"
              aria-label="Toggle password"
            >
              {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
          {err && <p className="text-xs font-semibold text-[#BA1A1A]">{err}</p>}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-[#C4C6CE] font-semibold text-[#44474E]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading || !password}
              className="px-4 py-2 rounded-xl bg-[#0B2341] text-white font-semibold hover:bg-[#000D21] disabled:opacity-50"
            >
              {loading ? 'Verifying…' : 'Verify & Continue'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
