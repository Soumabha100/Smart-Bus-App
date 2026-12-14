import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { ArrowRight, Eye, EyeOff, KeyRound, Lock, ShieldCheck, User } from 'lucide-react'
import { useAdminAuth } from '../auth/adminAuthHook'
import { KolkataSkylineMotif, OneGoBrandMark } from '../components/AdminBrandLogo'
import adminCoachArt from '../assets/admin-kolkata-coach.webp'

const loginSchema = z.object({
  username: z.string().trim().min(1, 'Username is required').max(64),
  password: z.string().min(1, 'Password is required').max(128),
})

type LoginFormValues = z.infer<typeof loginSchema>

export function AdminLoginPage() {
  const { login } = useAdminAuth()
  const navigate = useNavigate()
  const [showPassword, setShowPassword] = useState(false)
  const [serverError, setServerError] = useState<string | null>(null)

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { username: '', password: '' },
  })

  const onSubmit = async (values: LoginFormValues) => {
    setServerError(null)
    try {
      await login(values.username, values.password)
      navigate('/admin', { replace: true })
    } catch (err) {
      setServerError(
        err instanceof Error ? err.message : 'Unable to verify credentials. Check username and password.',
      )
    }
  }

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#FBF9F5] flex flex-col items-center justify-center px-4 py-8 sm:px-6 lg:py-10">
      {/* Subtle One Go Bus ambient backdrop & delicate Kolkata skyline motif */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden select-none"
      >
        <div
          className="absolute -top-32 -left-24 h-[420px] w-[420px] rounded-full opacity-70 blur-3xl"
          style={{ background: 'radial-gradient(circle, rgba(254, 230, 211, 0.9) 0%, rgba(251, 249, 245, 0) 70%)' }}
        />
        <div
          className="absolute -bottom-36 -right-24 h-[460px] w-[460px] rounded-full opacity-75 blur-3xl"
          style={{ background: 'radial-gradient(circle, rgba(215, 227, 244, 0.85) 0%, rgba(251, 249, 245, 0) 70%)' }}
        />
        {/* Subtle hairline transit grid */}
        <div
          className="absolute inset-0 opacity-[0.35]"
          style={{
            backgroundImage:
              'radial-gradient(rgba(11, 35, 65, 0.065) 1px, transparent 1px)',
            backgroundSize: '26px 26px',
          }}
        />
        <div className="absolute bottom-0 inset-x-0 flex justify-center opacity-55">
          <div className="w-full max-w-3xl px-8">
            <KolkataSkylineMotif />
          </div>
        </div>
      </div>

      {/* Centered Split Heritage Login Card */}
      <main className="relative z-10 w-full max-w-[920px] admin-login-enter">
        <div className="rounded-[28px] bg-white/95 backdrop-blur-xl border border-[#E5E1D8] shadow-[0_24px_60px_-16px_rgba(11,35,65,0.14),0_4px_16px_-4px_rgba(160,65,0,0.06)] overflow-hidden grid grid-cols-1 lg:grid-cols-12">
          {/* Visual Artwork Panel */}
          <div className="min-w-0 lg:col-span-5 bg-gradient-to-br from-[#FFF4EA] via-[#FEF8F2] to-[#F4F7FB] p-3.5 sm:p-5 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-[#EAE8E4]">
            <div className="relative overflow-hidden rounded-2xl border border-[#E5E1D8]/90 bg-[#FEE6D3]/35 shadow-sm">
              <img
                src={adminCoachArt}
                alt="One Go Bus express coach driving along Kolkata riverside with Howrah Bridge and Victoria Memorial"
                className="w-full max-w-full aspect-[16/10] sm:aspect-[16/9] lg:aspect-[4/5] object-cover object-[50%_62%] lg:object-center block"
                decoding="async"
                fetchPriority="high"
              />
            </div>

            <div className="mt-3 px-1 flex items-center justify-between gap-2 text-[11px] font-semibold text-[#44474E]">
              <span className="inline-flex items-center gap-1.5 text-[#0B2341]">
                <span className="w-2 h-2 rounded-full bg-[#FC7728]" aria-hidden="true" />
                West Bengal Transit Catalog
              </span>
              <span className="text-[#A04100] font-bold">v1.0.1</span>
            </div>
          </div>

          {/* Sign-In Form Panel */}
          <div className="min-w-0 lg:col-span-7 p-6 sm:p-9 lg:p-10 flex flex-col justify-between bg-white">
            <div>
              {/* Brand Header */}
              <div className="flex flex-wrap items-center justify-between gap-3 pb-5 border-b border-[#EFECE6]">
                <OneGoBrandMark />
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FBF9F5] border border-[#E5E1D8] px-3 py-1 text-[11px] font-bold text-[#0B2341] shadow-2xs">
                  <Lock className="w-3 h-3 text-[#A04100]" aria-hidden="true" />
                  Local access only
                </span>
              </div>

              <div className="mt-6">
                <h1 className="text-[24px] sm:text-[26px] font-extrabold tracking-tight text-[#000D21] leading-snug">
                  Sign in to Catalog Console
                </h1>
                <p className="text-[13px] text-[#44474E] mt-1 leading-relaxed">
                  Private loopback session for managing routes, stops, operators &amp; fares.
                </p>
              </div>

              <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4.5" noValidate>
                {serverError && (
                  <div
                    role="alert"
                    className="rounded-xl bg-[#FFDAD6] border border-[#BA1A1A]/35 px-3.5 py-2.5 text-xs font-semibold text-[#93000A]"
                  >
                    {serverError}
                  </div>
                )}

                <div className="space-y-1.5">
                  <label htmlFor="admin-username" className="block text-xs font-bold text-[#000D21]">
                    Administrator username
                  </label>
                  <div className="relative">
                    <User
                      className="w-4 h-4 text-[#526174] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="admin-username"
                      type="text"
                      autoComplete="username"
                      autoFocus
                      aria-invalid={errors.username ? 'true' : 'false'}
                      placeholder="e.g. soumabha"
                      {...register('username')}
                      className="w-full h-11 rounded-xl border border-[#D4D6DE] bg-[#FCFBF9] pl-10 pr-3.5 text-sm font-medium text-[#000D21] placeholder:text-[#74777F] focus:bg-white focus:border-[#0B2341] focus:ring-4 focus:ring-[#0B2341]/8 focus:outline-none transition-all"
                    />
                  </div>
                  {errors.username && (
                    <p className="text-xs font-semibold text-[#BA1A1A]">{errors.username.message}</p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="admin-password" className="block text-xs font-bold text-[#000D21]">
                    Password / passphrase
                  </label>
                  <div className="relative">
                    <KeyRound
                      className="w-4 h-4 text-[#526174] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="admin-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      aria-invalid={errors.password ? 'true' : 'false'}
                      placeholder="Enter your admin password"
                      {...register('password')}
                      className="w-full h-11 rounded-xl border border-[#D4D6DE] bg-[#FCFBF9] pl-10 pr-11 text-sm font-medium text-[#000D21] placeholder:text-[#74777F] focus:bg-white focus:border-[#0B2341] focus:ring-4 focus:ring-[#0B2341]/8 focus:outline-none transition-all"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-[#526174] hover:text-[#0B2341] hover:bg-[#EFECE6]/70 focus-visible:outline-2 focus-visible:outline-[#0B2341] transition-colors"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  {errors.password && (
                    <p className="text-xs font-semibold text-[#BA1A1A]">{errors.password.message}</p>
                  )}
                </div>

                <div className="pt-1.5">
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="group relative w-full h-12 rounded-xl bg-gradient-to-r from-[#0B2341] via-[#102E52] to-[#0B2341] text-white text-sm font-bold tracking-[0.01em] shadow-[0_12px_24px_-8px_rgba(11,35,65,0.45)] hover:shadow-[0_14px_28px_-6px_rgba(252,119,40,0.35)] hover:from-[#0E2B4F] hover:to-[#13355E] active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FC7728] transition-all duration-150 disabled:opacity-55 inline-flex items-center justify-center gap-2.5 cursor-pointer"
                  >
                    <ShieldCheck className="w-4 h-4 text-[#FC7728] shrink-0" aria-hidden="true" />
                    <span>{isSubmitting ? 'Verifying session…' : 'Sign in to Console'}</span>
                    <ArrowRight
                      className="w-4 h-4 text-white/80 transition-transform duration-150 group-hover:translate-x-0.5 shrink-0"
                      aria-hidden="true"
                    />
                  </button>
                </div>
              </form>
            </div>

            <div className="mt-6 pt-4 border-t border-[#EFECE6] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#44474E]">
              <span>
                Credentials synced from <span className="font-mono font-semibold text-[#0B2341]">.env.admin.local</span>
              </span>
              <span className="text-[#526174]">127.0.0.1 loopback · 1h session TTL</span>
            </div>
          </div>
        </div>
      </main>
    </div>
  )
}
