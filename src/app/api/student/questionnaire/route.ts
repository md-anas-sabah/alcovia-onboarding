import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseAdminClient } from '@/lib/supabase/admin'
import { getEffectiveNowUtc } from '@/lib/clock'
import {
  BranchingRule,
  QuestionItem,
  getVisibleQuestions,
} from '@/lib/questionnaire'

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const onboardingId = String(body.onboardingId || '')
    const rawAnswers = (body.answers || {}) as Record<string, string>

    if (!onboardingId) {
      return NextResponse.json({ error: 'Missing onboardingId' }, { status: 400 })
    }

    const supabase = createSupabaseAdminClient()
    const nowUtc = await getEffectiveNowUtc()

    const { data: onboarding } = await supabase
      .from('onboardings')
      .select('id, questionnaire_version_id')
      .eq('id', onboardingId)
      .single()

    if (!onboarding || !onboarding.questionnaire_version_id) {
      return NextResponse.json(
        { error: 'Student has not logged in or no questionnaire version pinned' },
        { status: 400 }
      )
    }

    const { data: version } = await supabase
      .from('questionnaire_versions')
      .select('id, questions, branching_rules')
      .eq('id', onboarding.questionnaire_version_id)
      .single()

    if (!version) {
      return NextResponse.json({ error: 'Questionnaire version not found' }, { status: 404 })
    }

    // Filter out any hidden answers deterministically
    const visible = getVisibleQuestions(
      version.questions as QuestionItem[],
      version.branching_rules as BranchingRule[],
      rawAnswers
    )
    const visibleIds = new Set(visible.map((q) => q.id))
    const sanitizedAnswers: Record<string, string> = {}
    for (const [k, v] of Object.entries(rawAnswers)) {
      if (visibleIds.has(k) && typeof v === 'string') {
        sanitizedAnswers[k] = v
      }
    }

    await supabase.from('questionnaire_responses').upsert({
      onboarding_id: onboardingId,
      version_id: version.id,
      answers: sanitizedAnswers,
      completed_at: nowUtc.toISOString(),
      updated_at: nowUtc.toISOString(),
    })

    await supabase
      .from('onboardings')
      .update({
        questionnaire_completed_at: nowUtc.toISOString(),
        updated_at: nowUtc.toISOString(),
      })
      .eq('id', onboardingId)

    return NextResponse.json({
      ok: true,
      visibleQuestionIds: Array.from(visibleIds),
      answers: sanitizedAnswers,
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
