import { DateTime } from 'luxon'
import { createSupabaseAdminClient } from './supabase/admin'
import { IST_ZONE } from './scheduling'

export interface AppConfigRow {
  id: string
  reminder_interval_hours: number
  quiet_hours_start_ist: number
  quiet_hours_end_ist: number
  max_reminders: number
  escalation_after_reminders: number
  form_token_ttl_hours: number
  demo_now_override: string | null
  updated_at: string
}

export async function getAppConfig(): Promise<AppConfigRow> {
  const supabase = createSupabaseAdminClient()
  const { data, error } = await supabase
    .from('app_config')
    .select('*')
    .eq('id', 'default')
    .single()

  if (error || !data) {
    throw new Error(`Failed to load app_config: ${error?.message ?? 'not found'}`)
  }

  return data as AppConfigRow
}

export async function getEffectiveNowUtc(): Promise<Date> {
  const config = await getAppConfig()
  if (config.demo_now_override) {
    return new Date(config.demo_now_override)
  }
  return new Date()
}

export async function fastForwardDemoClock(minutes: number): Promise<Date> {
  const supabase = createSupabaseAdminClient()
  const current = await getEffectiveNowUtc()
  const next = new Date(current.getTime() + minutes * 60_000)

  const { error } = await supabase
    .from('app_config')
    .update({
      demo_now_override: next.toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq('id', 'default')

  if (error) {
    throw new Error(`Failed to fast-forward demo clock: ${error.message}`)
  }

  return next
}

export async function setDemoClockIstTime(hour: number, minute = 0): Promise<Date> {
  const supabase = createSupabaseAdminClient()
  const current = await getEffectiveNowUtc()
  const ist = DateTime.fromJSDate(current, { zone: 'utc' })
    .setZone(IST_ZONE)
    .set({ hour, minute, second: 0, millisecond: 0 })
  const nextUtc = ist.toUTC().toJSDate()

  const { error } = await supabase
    .from('app_config')
    .update({
      demo_now_override: nextUtc.toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq('id', 'default')

  if (error) {
    throw new Error(`Failed to set demo clock: ${error.message}`)
  }

  return nextUtc
}

export async function resetDemoClock(): Promise<void> {
  const supabase = createSupabaseAdminClient()
  const { error } = await supabase
    .from('app_config')
    .update({
      demo_now_override: null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', 'default')

  if (error) {
    throw new Error(`Failed to reset demo clock: ${error.message}`)
  }
}
