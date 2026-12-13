import { NextRequest, NextResponse } from 'next/server'
import { isAuthorizedAdminRequest } from '@/lib/admin-auth'
import { createSupabaseAdminClient } from '@/lib/supabase/admin'
import { getAppConfig, getEffectiveNowUtc } from '@/lib/clock'
import { nextAllowedSendTimeUtc } from '@/lib/scheduling'

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!isAuthorizedAdminRequest(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const { id } = await params
    const body = await req.json()
    const action = String(body.action || '')
    const supabase = createSupabaseAdminClient()
    const nowUtc = await getEffectiveNowUtc()

    const { data: onboarding } = await supabase
      .from('onboardings')
      .select('id, stage, student_name, parent_email, parent_phone, student_phone')
      .eq('id', id)
      .single()

    if (!onboarding) {
      return NextResponse.json({ error: 'Onboarding not found' }, { status: 404 })
    }

    if (action === 'pause' || action === 'resume') {
      await supabase
        .from('onboardings')
        .update({ is_paused: action === 'pause', updated_at: nowUtc.toISOString() })
        .eq('id', id)
      return NextResponse.json({ ok: true, is_paused: action === 'pause' })
    }

    if (action === 'resend') {
      const jobType =
        onboarding.stage === 'FORM_SUBMITTED'
          ? 'SEND_APK_LINK'
          : 'SEND_PARENT_FORM_LINK'
      const channel = onboarding.stage === 'FORM_SUBMITTED' ? 'sms' : 'email'
      const recipient =
        channel === 'sms' ? onboarding.parent_phone : onboarding.parent_email

      await supabase.from('outbox_jobs').insert({
        onboarding_id: id,
        job_type: jobType,
        channel,
        recipient,
        payload: { manual_resend: true, student_name: onboarding.student_name },
        due_at: nowUtc.toISOString(),
        delivery_key: `${id}:MANUAL_RESEND:${Date.now()}`,
        created_at: nowUtc.toISOString(),
        updated_at: nowUtc.toISOString(),
      })

      return NextResponse.json({ ok: true, resent: jobType })
    }

    if (action === 'nudge') {
      const config = await getAppConfig()
      const due = nextAllowedSendTimeUtc(nowUtc, {
        quietHoursStartIst: config.quiet_hours_start_ist,
        quietHoursEndIst: config.quiet_hours_end_ist,
      })
      await supabase.from('outbox_jobs').insert({
        onboarding_id: id,
        job_type: 'ENGAGEMENT_NUDGE',
        channel: 'sms',
        recipient: onboarding.student_phone || onboarding.parent_phone,
        payload: {
          student_name: onboarding.student_name,
          reason: 'Daily study log not submitted',
        },
        due_at: due.toISOString(),
        delivery_key: `${id}:ENGAGEMENT_NUDGE:${Date.now()}`,
        created_at: nowUtc.toISOString(),
        updated_at: nowUtc.toISOString(),
      })
      return NextResponse.json({ ok: true, nudged: true })
    }

    return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
