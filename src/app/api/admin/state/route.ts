import { NextRequest, NextResponse } from 'next/server'
import { isAuthorizedAdminRequest } from '@/lib/admin-auth'
import { createSupabaseAdminClient } from '@/lib/supabase/admin'
import { getAppConfig, getEffectiveNowUtc } from '@/lib/clock'
import { formatIst } from '@/lib/scheduling'

export async function GET(req: NextRequest) {
  if (!isAuthorizedAdminRequest(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const supabase = createSupabaseAdminClient()
    const config = await getAppConfig()
    const nowUtc = await getEffectiveNowUtc()

    const [{ data: onboardings }, { data: outboxJobs }, { data: history }, { data: latestQuestionnaire }] =
      await Promise.all([
        supabase
          .from('onboardings')
          .select('id, enrollment_key, source, stage, stage_entered_at, is_paused, student_name, parent_name, parent_email, parent_phone, cro_id, reminder_count, needs_attention, attention_reason, created_at')
          .order('created_at', { ascending: false })
          .limit(50),
        supabase
          .from('outbox_jobs')
          .select('id, onboarding_id, job_type, channel, recipient, status, due_at, attempts, max_attempts, last_error, created_at')
          .order('created_at', { ascending: false })
          .limit(50),
        supabase
          .from('notification_history')
          .select('id, onboarding_id, channel, recipient, message_type, status, detail, created_at')
          .order('created_at', { ascending: false })
          .limit(100),
        supabase
          .from('questionnaire_versions')
          .select('id, version_number, questions, branching_rules')
          .eq('is_published', true)
          .order('version_number', { ascending: false })
          .limit(1)
          .maybeSingle(),
      ])

    return NextResponse.json({
      effectiveNowUtc: nowUtc.toISOString(),
      effectiveNowIst: formatIst(nowUtc),
      config,
      onboardings: onboardings ?? [],
      outboxJobs: outboxJobs ?? [],
      history: history ?? [],
      latestQuestionnaire: latestQuestionnaire ?? null,
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
