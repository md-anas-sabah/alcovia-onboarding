import { createSupabaseAdminClient } from '@/lib/supabase/admin'
import { BranchingRule, QuestionItem } from '@/lib/questionnaire'
import StudentAppClient from './StudentAppClient'

// This route reads per-request data (onboardingId param + database lookup), so
// it must render dynamically rather than being statically prerendered.
export const instant = false

export default async function StudentAppPage({
  params,
}: {
  params: Promise<{ onboardingId: string }>
}) {
  const { onboardingId } = await params
  const supabase = createSupabaseAdminClient()

  const { data: onboarding } = await supabase
    .from('onboardings')
    .select('id, student_name, stage, first_login_at, questionnaire_version_id, questionnaire_completed_at')
    .eq('id', onboardingId)
    .maybeSingle()

  if (!onboarding) {
    return (
      <main className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-sm w-full bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
          <h1 className="text-lg font-semibold text-slate-900">Student Not Found</h1>
        </div>
      </main>
    )
  }

  let versionQuery = supabase
    .from('questionnaire_versions')
    .select('id, questions, branching_rules')

  if (onboarding.questionnaire_version_id) {
    versionQuery = versionQuery.eq('id', onboarding.questionnaire_version_id)
  } else {
    versionQuery = versionQuery
      .eq('is_published', true)
      .order('version_number', { ascending: false })
      .limit(1)
  }

  const { data: version } = await versionQuery.maybeSingle()
  const { data: responseRow } = await supabase
    .from('questionnaire_responses')
    .select('answers, completed_at')
    .eq('onboarding_id', onboardingId)
    .maybeSingle()

  return (
    <main className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
      <div className="max-w-sm w-full bg-white rounded-3xl border border-slate-200 p-6 shadow-md space-y-4">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
            Alcovia Student App
          </span>
          <span className="text-xs px-2 py-0.5 rounded bg-slate-100 text-slate-700">
            {onboarding.stage}
          </span>
        </div>
        <h1 className="text-xl font-semibold text-slate-900">
          Hi, {onboarding.student_name}
        </h1>
        <StudentAppClient
          onboardingId={onboarding.id}
          studentName={onboarding.student_name}
          initialLoggedIn={Boolean(onboarding.first_login_at)}
          questions={(version?.questions as QuestionItem[]) ?? []}
          rules={(version?.branching_rules as BranchingRule[]) ?? []}
          initialAnswers={(responseRow?.answers as Record<string, string>) ?? {}}
          initialCompleted={Boolean(responseRow?.completed_at || onboarding.questionnaire_completed_at)}
        />
      </div>
    </main>
  )
}
