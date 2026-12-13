import { cookies } from 'next/headers'
import { NextRequest } from 'next/server'

export const ADMIN_COOKIE_NAME = 'alcovia_admin_key'

export function getExpectedAdminKey(): string {
  return process.env.ADMIN_ACCESS_KEY || 'alcovia-admin-dev-key'
}

export function isAuthorizedAdminRequest(req: NextRequest): boolean {
  const expected = getExpectedAdminKey()
  const headerKey = req.headers.get('x-admin-key')
  const cookieKey = req.cookies.get(ADMIN_COOKIE_NAME)?.value
  return headerKey === expected || cookieKey === expected
}

export async function isAuthorizedAdminSession(): Promise<boolean> {
  const expected = getExpectedAdminKey()
  const cookieStore = await cookies()
  return cookieStore.get(ADMIN_COOKIE_NAME)?.value === expected
}
