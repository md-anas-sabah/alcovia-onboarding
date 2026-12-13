import { NextRequest, NextResponse } from 'next/server'
import { isAuthorizedAdminRequest } from '@/lib/admin-auth'
import { startOnboarding } from '@/lib/onboarding-service'

export async function POST(req: NextRequest) {
  if (!isAuthorizedAdminRequest(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const body = await req.json()
    const enrollmentKey = String(body.enrollment_key || '').trim()
    const eventKey = String(body.event_key || `trial:${enrollmentKey}`).trim()

    if (!enrollmentKey || !body.student_name || !body.parent_email || !body.parent_phone) {
      return NextResponse.json(
        { error: 'Missing required fields: enrollment_key, student_name, parent_email, parent_phone' },
        { status: 400 }
      )
    }

    const result = await startOnboarding({
      eventKey,
      enrollmentKey,
      source: 'admin_trial',
      studentName: String(body.student_name),
      parentName: String(body.parent_name || 'Parent'),
      parentEmail: String(body.parent_email),
      parentPhone: String(body.parent_phone),
      studentPhone: body.student_phone ? String(body.student_phone) : null,
      croId: body.cro_id ? String(body.cro_id) : 'cro_ananya',
      rawPayload: body,
    })

    return NextResponse.json(result, { status: 200 })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
