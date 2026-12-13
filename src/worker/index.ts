import { createSupabaseAdminClient } from '../lib/supabase/admin'
import { getAppConfig, getEffectiveNowUtc, AppConfigRow } from '../lib/clock'
import {
  computeNextReminderDueUtc,
  isWithinQuietHours,
  nextAllowedSendTimeUtc,
} from '../lib/scheduling'

export interface OutboxJob {
  id: string
  onboarding_id: string
  job_type: string
  channel: 'email' | 'sms' | 'whatsapp' | 'internal_cro'
  recipient: string
  payload: Record<string, unknown>
  status: string
  due_at: string
  attempts: number
  max_attempts: number
  delivery_key: string
}

interface OnboardingRow {
  id: string
  stage: string
  is_paused: boolean
  student_name: string
  parent_name: string
  parent_email: string
  parent_phone: string
  cro_id: string
  reminder_count: number
}

function mockSend(
  job: OutboxJob,
  attemptNumber: number
): { ok: true; providerMessageId: string } | { ok: false; error: string } {
  const target = job.recipient.toLowerCase()
  if (target.includes('fail-always')) {
    return { ok: false, error: `Mock permanent/exhausted failure for ${job.channel}` }
  }
  if (target.includes('transient') && attemptNumber < 3) {
    return { ok: false, error: `Mock transient ${job.channel} gateway timeout (attempt ${attemptNumber})` }
  }
  return {
    ok: true,
    providerMessageId: `mock_${job.channel}_${job.id.slice(0, 8)}_${attemptNumber}`,
  }
}

async function logHistory(params: {
  onboardingId: string
  jobId: string
  channel: string
  recipient: string
  messageType: string
  status: 'DELIVERED' | 'FAILED' | 'DEFERRED' | 'FALLBACK_QUEUED'
  detail: string
  nowUtc: Date
}) {
  const supabase = createSupabaseAdminClient()
  await supabase.from('notification_history').insert({
    onboarding_id: params.onboardingId,
    job_id: params.jobId,
    channel: params.channel,
    recipient: params.recipient,
    message_type: params.messageType,
    status: params.status,
    detail: params.detail,
    created_at: params.nowUtc.toISOString(),
  })
}

async function scheduleNextReminderIfNeeded(
  job: OutboxJob,
  onboarding: OnboardingRow,
  config: AppConfigRow,
  nowUtc: Date
) {
  const isFormReminder = job.job_type === 'REMIND_PARENT_FORM'
  const isInstallReminder = job.job_type === 'REMIND_APP_INSTALL'
  if (!isFormReminder && !isInstallReminder) return

  const supabase = createSupabaseAdminClient()
  const nextCount = onboarding.reminder_count + 1

  const shouldEscalate = nextCount >= config.escalation_after_reminders
  await supabase
    .from('onboardings')
    .update({
      reminder_count: nextCount,
      stage: shouldEscalate ? 'ESCALATED' : onboarding.stage,
      needs_attention: shouldEscalate ? true : undefined,
      attention_reason: shouldEscalate
        ? `${isFormReminder ? 'Parent form' : 'App install'} still pending after ${nextCount} reminders`
        : undefined,
      updated_at: nowUtc.toISOString(),
    })
    .eq('id', onboarding.id)

  if (nextCount >= config.max_reminders) {
    return
  }

  const nextDue = computeNextReminderDueUtc(nowUtc, config.reminder_interval_hours, {
    quietHoursStartIst: config.quiet_hours_start_ist,
    quietHoursEndIst: config.quiet_hours_end_ist,
  })

  const nextSeq = nextCount + 1
  const parentJobType = isFormReminder ? 'REMIND_PARENT_FORM' : 'REMIND_APP_INSTALL'
  const croJobType = isFormReminder ? 'REMIND_CRO_FORM' : 'REMIND_CRO_INSTALL'

  await supabase.from('outbox_jobs').insert([
    {
      onboarding_id: onboarding.id,
      job_type: parentJobType,
      channel: 'email',
      recipient: onboarding.parent_email,
      payload: {
        ...job.payload,
        reminder_seq: nextSeq,
      },
      due_at: nextDue.toISOString(),
      delivery_key: `${onboarding.id}:${parentJobType}:email:${nextSeq}`,
      created_at: nowUtc.toISOString(),
      updated_at: nowUtc.toISOString(),
    },
    {
      onboarding_id: onboarding.id,
      job_type: croJobType,
      channel: 'internal_cro',
      recipient: onboarding.cro_id,
      payload: {
        student_name: onboarding.student_name,
        parent_name: onboarding.parent_name,
        reminder_seq: nextSeq,
      },
      due_at: nextDue.toISOString(),
      delivery_key: `${onboarding.id}:${croJobType}:internal_cro:${nextSeq}`,
      created_at: nowUtc.toISOString(),
      updated_at: nowUtc.toISOString(),
    },
  ])
}

export async function processOutboxBatch(workerId = 'worker-1'): Promise<number> {
  const supabase = createSupabaseAdminClient()
  const config = await getAppConfig()
  const nowUtc = await getEffectiveNowUtc()

  const { data: jobs, error } = await supabase.rpc('claim_outbox_jobs', {
    p_worker_id: workerId,
    p_now: nowUtc.toISOString(),
    p_limit: 10,
    p_lease_seconds: 60,
  })

  if (error) {
    throw new Error(`claim_outbox_jobs failed: ${error.message}`)
  }

  const claimed = (jobs ?? []) as OutboxJob[]
  for (const job of claimed) {
    const { data: onboarding } = await supabase
      .from('onboardings')
      .select('id, stage, is_paused, student_name, parent_name, parent_email, parent_phone, cro_id, reminder_count')
      .eq('id', job.onboarding_id)
      .single()

    const isEligible =
      onboarding &&
      ((onboarding.stage === 'AWAITING_PARENT_FORM' &&
        ['SEND_PARENT_FORM_LINK', 'NOTIFY_CRO_NEW_ONBOARDING', 'REMIND_PARENT_FORM', 'REMIND_CRO_FORM'].includes(job.job_type)) ||
        (onboarding.stage === 'FORM_SUBMITTED' &&
          ['SEND_APK_LINK', 'REMIND_APP_INSTALL', 'REMIND_CRO_INSTALL'].includes(job.job_type)) ||
        (onboarding.stage === 'ACTIVE' && job.job_type === 'ENGAGEMENT_NUDGE'))

    if (!isEligible) {
      await supabase
        .from('outbox_jobs')
        .update({ status: 'CANCELLED', locked_until: null, locked_by: null, updated_at: nowUtc.toISOString() })
        .eq('id', job.id)
      continue
    }

    if (onboarding.is_paused) {
      const deferredTo = new Date(nowUtc.getTime() + 15 * 60_000)
      await supabase
        .from('outbox_jobs')
        .update({
          status: 'PENDING',
          due_at: deferredTo.toISOString(),
          locked_until: null,
          locked_by: null,
          updated_at: nowUtc.toISOString(),
        })
        .eq('id', job.id)
      continue
    }

    const quietConfig = {
      quietHoursStartIst: config.quiet_hours_start_ist,
      quietHoursEndIst: config.quiet_hours_end_ist,
    }

    if (job.channel !== 'internal_cro' && isWithinQuietHours(nowUtc, quietConfig)) {
      const nextAllowed = nextAllowedSendTimeUtc(nowUtc, quietConfig)
      await supabase
        .from('outbox_jobs')
        .update({
          status: 'PENDING',
          due_at: nextAllowed.toISOString(),
          locked_until: null,
          locked_by: null,
          updated_at: nowUtc.toISOString(),
        })
        .eq('id', job.id)

      await logHistory({
        onboardingId: onboarding.id,
        jobId: job.id,
        channel: job.channel,
        recipient: job.recipient,
        messageType: job.job_type,
        status: 'DEFERRED',
        detail: `Deferred due to IST quiet hours until ${nextAllowed.toISOString()}`,
        nowUtc,
      })
      continue
    }

    // Idempotency barrier: if receipt already exists, do not re-send
    const { data: existingReceipt } = await supabase
      .from('delivery_receipts')
      .select('delivery_key')
      .eq('delivery_key', job.delivery_key)
      .maybeSingle()

    if (existingReceipt) {
      await supabase
        .from('outbox_jobs')
        .update({
          status: 'COMPLETED',
          locked_until: null,
          locked_by: null,
          updated_at: nowUtc.toISOString(),
        })
        .eq('id', job.id)
      continue
    }

    const attemptNumber = job.attempts + 1
    const result = mockSend(job, attemptNumber)

    if (result.ok) {
      await supabase.from('delivery_receipts').insert({
        delivery_key: job.delivery_key,
        job_id: job.id,
        onboarding_id: onboarding.id,
        channel: job.channel,
        recipient: job.recipient,
        status: 'DELIVERED',
        provider_message_id: result.providerMessageId,
        attempt_number: attemptNumber,
        delivered_at: nowUtc.toISOString(),
      })

      await supabase
        .from('outbox_jobs')
        .update({
          status: 'COMPLETED',
          attempts: attemptNumber,
          locked_until: null,
          locked_by: null,
          updated_at: nowUtc.toISOString(),
        })
        .eq('id', job.id)

      await logHistory({
        onboardingId: onboarding.id,
        jobId: job.id,
        channel: job.channel,
        recipient: job.recipient,
        messageType: job.job_type,
        status: 'DELIVERED',
        detail: `Delivered (${result.providerMessageId})`,
        nowUtc,
      })

      await scheduleNextReminderIfNeeded(job, onboarding as OnboardingRow, config, nowUtc)
    } else if (attemptNumber < job.max_attempts) {
      const backoffMinutes = Math.min(60, 2 ** attemptNumber)
      const retryAt = new Date(nowUtc.getTime() + backoffMinutes * 60_000)

      await supabase
        .from('outbox_jobs')
        .update({
          status: 'PENDING',
          attempts: attemptNumber,
          due_at: retryAt.toISOString(),
          last_error: result.error,
          locked_until: null,
          locked_by: null,
          updated_at: nowUtc.toISOString(),
        })
        .eq('id', job.id)
    } else {
      await supabase
        .from('outbox_jobs')
        .update({
          status: 'FAILED_EXHAUSTED',
          attempts: attemptNumber,
          last_error: result.error,
          locked_until: null,
          locked_by: null,
          updated_at: nowUtc.toISOString(),
        })
        .eq('id', job.id)

      await logHistory({
        onboardingId: onboarding.id,
        jobId: job.id,
        channel: job.channel,
        recipient: job.recipient,
        messageType: job.job_type,
        status: 'FAILED',
        detail: result.error,
        nowUtc,
      })

      await supabase
        .from('onboardings')
        .update({
          needs_attention: true,
          attention_reason: `Delivery exhausted on ${job.channel}: ${result.error}`,
          updated_at: nowUtc.toISOString(),
        })
        .eq('id', onboarding.id)

      // Channel fallback: SMS -> email
      if (job.channel === 'sms') {
        const fallbackKey = `${job.delivery_key}:fallback:email`
        await supabase.from('outbox_jobs').insert({
          onboarding_id: onboarding.id,
          job_type: job.job_type,
          channel: 'email',
          recipient: onboarding.parent_email,
          payload: job.payload,
          due_at: nowUtc.toISOString(),
          delivery_key: fallbackKey,
          created_at: nowUtc.toISOString(),
          updated_at: nowUtc.toISOString(),
        })
        await logHistory({
          onboardingId: onboarding.id,
          jobId: job.id,
          channel: 'email',
          recipient: onboarding.parent_email,
          messageType: job.job_type,
          status: 'FALLBACK_QUEUED',
          detail: `Fallback email queued after SMS failure`,
          nowUtc,
        })
      }
    }
  }

  return claimed.length
}

async function main() {
  const workerId = `worker-${process.pid}`
  console.log(`[worker] started ${workerId}`)
  while (true) {
    try {
      const count = await processOutboxBatch(workerId)
      if (count > 0) {
        console.log(`[worker] processed ${count} job(s)`)
      }
    } catch (err) {
      console.error('[worker] batch error:', err)
    }
    await new Promise((r) => setTimeout(r, 2000))
  }
}

if (require.main === module) {
  main()
}
