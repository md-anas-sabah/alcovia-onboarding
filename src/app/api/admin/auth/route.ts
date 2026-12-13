import { NextRequest, NextResponse } from 'next/server'
import { ADMIN_COOKIE_NAME, getExpectedAdminKey } from '@/lib/admin-auth'

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const key = String(body.key || '')

    if (key !== getExpectedAdminKey()) {
      return NextResponse.json({ error: 'Invalid admin key' }, { status: 401 })
    }

    const res = NextResponse.json({ ok: true })
    res.cookies.set(ADMIN_COOKIE_NAME, key, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
    })
    return res
  } catch {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
  }
}
