import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseAdminClient } from '@/lib/supabase/admin'
import { getEffectiveNowUtc } from '@/lib/clock'

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const onboardingId = String(body.onboardingId || '')
    if (!onboardingId) {
      return NextResponse.json({ error: 'Missing onboardingId' }, { status: 400 })
    }

    const supabase = createSupabaseAdminClient()
    const nowUtc = await getEffectiveNowUtc()

    const { data: onboarding } = await supabase
      .from('onboardings')
      .select('id, stage, first_login_at, questionnaire_version_id, student_name, student_phone')
      .eq('id', onboardingId)
      .single()

    if (!onboarding) {
      return NextResponse.json({ error: 'Onboarding not found' }, { status: 404 })
    }

    let versionId = onboarding.questionnaire_version_id
    if (!versionId) {
      const { data: latestVersion } = await supabase
        .from('questionnaire_versions')
        .select('id')
        .eq('is_published', true)
        .order('version_number', { ascending: false })
        .limit(1)
        .single()
      versionId = latestVersion?.id ?? null
    }

    if (!onboarding.first_login_at) {
      await supabase
        .from('onboardings')
        .update({
          stage: 'ACTIVE',
          stage_entered_at: nowUtc.toISOString(),
          first_login_at: nowUtc.toISOString(),
          questionnaire_version_id: versionId,
          needs_attention: false,
          attention_reason: null,
          updated_at: nowUtc.toISOString(),
        })
        .eq('id', onboardingId)

      await supabase
        .from('outbox_jobs')
        .update({ status: 'CANCELLED', updated_at: nowUtc.toISOString() })
        .eq('onboarding_id', onboardingId)
        .in('job_type', ['REMIND_APP_INSTALL', 'REMIND_CRO_INSTALL'])
        .eq('status', 'PENDING')

      await supabase.from('notification_history').insert({
        onboarding_id: onboardingId,
        channel: 'app',
        recipient: onboarding.student_phone || onboarding.student_name,
        message_type: 'FIRST_LOGIN_ACTIVATED',
        status: 'DELIVERED',
        detail: 'First authenticated student login observed (activation signal)',
        created_at: nowUtc.toISOString(),
      })
    }

    return NextResponse.json({ ok: true, onboardingId, versionId })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
