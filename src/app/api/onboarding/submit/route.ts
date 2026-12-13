import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseAdminClient } from '@/lib/supabase/admin'
import { getAppConfig, getEffectiveNowUtc } from '@/lib/clock'
import { computeNextReminderDueUtc } from '@/lib/scheduling'
import { validateParentToken } from '@/lib/onboarding-service'

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const token = String(body.token || '')
    const validation = await validateParentToken(token)

    if (!validation.valid) {
      return NextResponse.json({ error: `Token ${validation.reason}` }, { status: 400 })
    }

    const supabase = createSupabaseAdminClient()
    const config = await getAppConfig()
    const nowUtc = await getEffectiveNowUtc()
    const onboardingId = validation.onboarding.id

    const { data: onboarding } = await supabase
      .from('onboardings')
      .select('id, stage, student_name, parent_name, parent_email, parent_phone, student_phone, cro_id')
      .eq('id', onboardingId)
      .single()

    if (!onboarding) {
      return NextResponse.json({ error: 'Onboarding not found' }, { status: 404 })
    }

    if (onboarding.stage === 'FORM_SUBMITTED' || onboarding.stage === 'ACTIVE') {
      return NextResponse.json({ ok: true, alreadySubmitted: true, onboardingId })
    }

    const studentPhone = body.student_phone
      ? String(body.student_phone).trim()
      : onboarding.student_phone

    await supabase
      .from('onboardings')
      .update({
        stage: 'FORM_SUBMITTED',
        stage_entered_at: nowUtc.toISOString(),
        student_phone: studentPhone || null,
        parent_form_data: {
          school: body.school || '',
          grade: body.grade || '',
          preferred_slot: body.preferred_slot || '',
        },
        apk_sent_at: nowUtc.toISOString(),
        reminder_count: 0,
        needs_attention: false,
        attention_reason: null,
        updated_at: nowUtc.toISOString(),
      })
      .eq('id', onboardingId)

    // Cancel pending Stage 3 form reminders
    await supabase
      .from('outbox_jobs')
      .update({ status: 'CANCELLED', updated_at: nowUtc.toISOString() })
      .eq('onboarding_id', onboardingId)
      .in('job_type', ['REMIND_PARENT_FORM', 'REMIND_CRO_FORM'])
      .eq('status', 'PENDING')

    const firstInstallReminderDue = computeNextReminderDueUtc(
      nowUtc,
      config.reminder_interval_hours,
      {
        quietHoursStartIst: config.quiet_hours_start_ist,
        quietHoursEndIst: config.quiet_hours_end_ist,
      }
    )

    const jobs: Array<Record<string, unknown>> = [
      {
        onboarding_id: onboardingId,
        job_type: 'SEND_APK_LINK',
        channel: 'sms',
        recipient: onboarding.parent_phone,
        payload: {
          student_name: onboarding.student_name,
          apk_url: 'https://alcovia.example/app.apk',
          student_portal_path: `/student/${onboardingId}`,
        },
        due_at: nowUtc.toISOString(),
        delivery_key: `${onboardingId}:SEND_APK_LINK:parent_sms:0`,
        created_at: nowUtc.toISOString(),
        updated_at: nowUtc.toISOString(),
      },
      {
        onboarding_id: onboardingId,
        job_type: 'REMIND_APP_INSTALL',
        channel: 'email',
        recipient: onboarding.parent_email,
        payload: {
          student_name: onboarding.student_name,
          student_portal_path: `/student/${onboardingId}`,
          reminder_seq: 1,
        },
        due_at: firstInstallReminderDue.toISOString(),
        delivery_key: `${onboardingId}:REMIND_APP_INSTALL:email:1`,
        created_at: nowUtc.toISOString(),
        updated_at: nowUtc.toISOString(),
      },
      {
        onboarding_id: onboardingId,
        job_type: 'REMIND_CRO_INSTALL',
        channel: 'internal_cro',
        recipient: onboarding.cro_id,
        payload: {
          student_name: onboarding.student_name,
          reminder_seq: 1,
        },
        due_at: firstInstallReminderDue.toISOString(),
        delivery_key: `${onboardingId}:REMIND_CRO_INSTALL:internal_cro:1`,
        created_at: nowUtc.toISOString(),
        updated_at: nowUtc.toISOString(),
      },
    ]

    if (studentPhone) {
      jobs.push({
        onboarding_id: onboardingId,
        job_type: 'SEND_APK_LINK',
        channel: 'sms',
        recipient: studentPhone,
        payload: {
          student_name: onboarding.student_name,
          apk_url: 'https://alcovia.example/app.apk',
          student_portal_path: `/student/${onboardingId}`,
        },
        due_at: nowUtc.toISOString(),
        delivery_key: `${onboardingId}:SEND_APK_LINK:student_sms:0`,
        created_at: nowUtc.toISOString(),
        updated_at: nowUtc.toISOString(),
      })
    }

    await supabase.from('outbox_jobs').insert(jobs)

    return NextResponse.json({
      ok: true,
      onboardingId,
      studentPortalPath: `/student/${onboardingId}`,
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
