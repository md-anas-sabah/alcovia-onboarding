import { Suspense } from 'react'
import { isAuthorizedAdminSession } from '@/lib/admin-auth'
import AdminDashboard from './AdminDashboard'

async function AdminGate() {
  const authorized = await isAuthorizedAdminSession()
  return <AdminDashboard initialAuthorized={authorized} />
}

export default function AdminPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-slate-500">Loading admin...</div>}>
      <AdminGate />
    </Suspense>
  )
}
