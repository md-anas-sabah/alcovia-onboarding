import { NextRequest, NextResponse } from 'next/server'
import { isAuthorizedAdminRequest } from '@/lib/admin-auth'
import {
  fastForwardDemoClock,
  resetDemoClock,
  setDemoClockIstTime,
} from '@/lib/clock'
import { formatIst } from '@/lib/scheduling'

export async function POST(req: NextRequest) {
  if (!isAuthorizedAdminRequest(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const body = await req.json()
    const action = String(body.action || '')

    if (action === 'fast_forward') {
      const minutes = Number(body.minutes || 0)
      const next = await fastForwardDemoClock(minutes)
      return NextResponse.json({
        effectiveNowUtc: next.toISOString(),
        effectiveNowIst: formatIst(next),
      })
    }

    if (action === 'set_ist') {
      const hour = Number(body.hour ?? 9)
      const minute = Number(body.minute ?? 0)
      const next = await setDemoClockIstTime(hour, minute)
      return NextResponse.json({
        effectiveNowUtc: next.toISOString(),
        effectiveNowIst: formatIst(next),
      })
    }

    if (action === 'reset') {
      await resetDemoClock()
      const now = new Date()
      return NextResponse.json({
        effectiveNowUtc: now.toISOString(),
        effectiveNowIst: formatIst(now),
      })
    }

    return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
