import { validateParentToken } from '@/lib/onboarding-service'
import { formatIst } from '@/lib/scheduling'
import ParentFormClient from './ParentFormClient'

// This route reads per-request data (token param + database lookup), so it
// must render dynamically rather than being statically prerendered.
export const instant = false

export default async function ParentOnboardingPage({
  params,
}: {
  params: Promise<{ token: string }>
}) {
  const { token } = await params
  const result = await validateParentToken(token)

  if (!result.valid) {
    return (
      <main className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
          <h1 className="text-xl font-semibold text-slate-900">
            {result.reason === 'expired'
              ? 'Onboarding Link Expired'
              : 'Invalid Onboarding Link'}
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            {result.reason === 'expired'
              ? 'This secure parent onboarding link has expired. Please contact your Alcovia CRO for a fresh link.'
              : 'This onboarding link is invalid or no longer active.'}
          </p>
        </div>
      </main>
    )
  }

  const { onboarding } = result

  return (
    <main className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
      <div className="max-w-lg w-full bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium uppercase tracking-wider text-indigo-600">
            Alcovia Parent Onboarding
          </span>
          <span className="text-xs px-2 py-1 rounded bg-slate-100 text-slate-700">
            {onboarding.stage}
          </span>
        </div>

        <h1 className="text-2xl font-semibold text-slate-900">
          Welcome, {onboarding.parent_name}
        </h1>
        <p className="text-sm text-slate-600">
          You are completing onboarding for{' '}
          <span className="font-medium text-slate-900">
            {onboarding.student_name}
          </span>
          .
        </p>

        <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-xs text-slate-600">
          Link valid until:{' '}
          <span className="font-medium text-slate-800">
            {formatIst(onboarding.form_token_expires_at)}
          </span>
        </div>

        <ParentFormClient
          token={token}
          initialStage={onboarding.stage}
          onboardingId={onboarding.id}
        />
      </div>
    </main>
  )
}
