import { NextRequest, NextResponse } from 'next/server'
import { isAuthorizedAdminRequest } from '@/lib/admin-auth'
import { createSupabaseAdminClient } from '@/lib/supabase/admin'

export async function POST(req: NextRequest) {
  if (!isAuthorizedAdminRequest(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const body = await req.json()
    const supabase = createSupabaseAdminClient()

    const { error } = await supabase
      .from('app_config')
      .update({
        reminder_interval_hours: Number(body.reminder_interval_hours ?? 4),
        quiet_hours_start_ist: Number(body.quiet_hours_start_ist ?? 8),
        quiet_hours_end_ist: Number(body.quiet_hours_end_ist ?? 20),
        max_reminders: Number(body.max_reminders ?? 6),
        escalation_after_reminders: Number(body.escalation_after_reminders ?? 3),
        updated_at: new Date().toISOString(),
      })
      .eq('id', 'default')

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    return NextResponse.json({ ok: true })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
