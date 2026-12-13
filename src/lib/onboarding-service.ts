import { createSupabaseAdminClient } from './supabase/admin'
import { getAppConfig, getEffectiveNowUtc } from './clock'
import { computeNextReminderDueUtc } from './scheduling'
import { generateRawToken, hashToken } from './tokens'

export interface StartOnboardingInput {
  eventKey: string
  enrollmentKey: string
  source: 'payment_webhook' | 'admin_trial'
  studentName: string
  parentName: string
  parentEmail: string
  parentPhone: string
  studentPhone?: string | null
  croId?: string
  rawPayload?: Record<string, unknown>
}

export interface StartOnboardingResult {
  deduplicated: boolean
  created: boolean
  onboarding_id: string
}

export async function startOnboarding(
  input: StartOnboardingInput
): Promise<StartOnboardingResult> {
  const supabase = createSupabaseAdminClient()
  const config = await getAppConfig()
  const nowUtc = await getEffectiveNowUtc()

  const rawToken = generateRawToken()
  const tokenHash = hashToken(rawToken)
  const expiresAt = new Date(
    nowUtc.getTime() + config.form_token_ttl_hours * 3600_000
  )

  const firstReminderDue = computeNextReminderDueUtc(
    nowUtc,
    config.reminder_interval_hours,
    {
      quietHoursStartIst: config.quiet_hours_start_ist,
      quietHoursEndIst: config.quiet_hours_end_ist,
    }
  )

  const { data, error } = await supabase.rpc('start_onboarding_tx', {
    p_event_key: input.eventKey,
    p_enrollment_key: input.enrollmentKey,
    p_source: input.source,
    p_student_name: input.studentName,
    p_parent_name: input.parentName,
    p_parent_email: input.parentEmail,
    p_parent_phone: input.parentPhone,
    p_student_phone: input.studentPhone ?? null,
    p_cro_id: input.croId ?? 'cro_ananya',
    p_form_token_hash: tokenHash,
    p_form_token_expires_at: expiresAt.toISOString(),
    p_form_link_path: `/onboarding/${rawToken}`,
    p_now: nowUtc.toISOString(),
    p_first_reminder_due_at: firstReminderDue.toISOString(),
    p_payload: input.rawPayload ?? {},
  })

  if (error) {
    throw new Error(`start_onboarding_tx failed: ${error.message}`)
  }

  return data as StartOnboardingResult
}

export interface ValidatedParentOnboarding {
  id: string
  student_name: string
  parent_name: string
  stage: string
  form_token_expires_at: string
}

export async function validateParentToken(
  rawToken: string
): Promise<
  | { valid: true; onboarding: ValidatedParentOnboarding }
  | { valid: false; reason: 'invalid' | 'expired' }
> {
  const supabase = createSupabaseAdminClient()
  const tokenHash = hashToken(rawToken)
  const nowUtc = await getEffectiveNowUtc()

  const { data, error } = await supabase
    .from('onboardings')
    .select('id, student_name, parent_name, stage, form_token_expires_at')
    .eq('form_token_hash', tokenHash)
    .maybeSingle()

  if (error || !data) {
    return { valid: false, reason: 'invalid' }
  }

  if (
    data.form_token_expires_at &&
    new Date(data.form_token_expires_at).getTime() < nowUtc.getTime()
  ) {
    return { valid: false, reason: 'expired' }
  }

  return { valid: true, onboarding: data as ValidatedParentOnboarding }
}
