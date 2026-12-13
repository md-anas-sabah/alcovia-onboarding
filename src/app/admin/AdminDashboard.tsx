'use client'

import { useCallback, useEffect, useState } from 'react'

interface Onboarding {
  id: string
  enrollment_key: string
  source: string
  stage: string
  stage_entered_at: string
  is_paused: boolean
  student_name: string
  parent_name: string
  parent_email: string
  parent_phone: string
  cro_id: string
  reminder_count: number
  needs_attention: boolean
  attention_reason: string | null
  created_at: string
}

interface OutboxJob {
  id: string
  onboarding_id: string
  job_type: string
  channel: string
  recipient: string
  status: string
  due_at: string
  attempts: number
  max_attempts: number
  last_error: string | null
}

interface HistoryItem {
  id: string
  onboarding_id: string
  channel: string
  recipient: string
  message_type: string
  status: string
  detail: string | null
  created_at: string
}

interface AdminState {
  effectiveNowUtc: string
  effectiveNowIst: string
  onboardings: Onboarding[]
  outboxJobs: OutboxJob[]
  history: HistoryItem[]
}

export default function AdminDashboard({ initialAuthorized }: { initialAuthorized: boolean }) {
  const [authorized, setAuthorized] = useState(initialAuthorized)
  const [adminKey, setAdminKey] = useState('')
  const [state, setState] = useState<AdminState | null>(null)
  const [statusMsg, setStatusMsg] = useState<string | null>(null)

  const [enrollmentKey, setEnrollmentKey] = useState('enr_aarav_sharma')
  const [studentName, setStudentName] = useState('Aarav Sharma')
  const [parentName, setParentName] = useState('Meera Sharma')
  const [parentEmail, setParentEmail] = useState('meera.sharma@example.com')
  const [parentPhone, setParentPhone] = useState('+919876543210')

  const loadState = useCallback(async () => {
    const res = await fetch('/api/admin/state', { cache: 'no-store' })
    if (res.status === 401) {
      setAuthorized(false)
      return
    }
    if (res.ok) {
      setState(await res.json())
    }
  }, [])

  useEffect(() => {
    if (!authorized) return
    let ignore = false
    fetch('/api/admin/state', { cache: 'no-store' })
      .then(async (res) => {
        if (ignore) return
        if (res.status === 401) {
          setAuthorized(false)
          return
        }
        if (res.ok) {
          setState(await res.json())
        }
      })
      .catch(() => {})
    return () => {
      ignore = true
    }
  }, [authorized])

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault()
    const res = await fetch('/api/admin/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: adminKey }),
    })
    if (res.ok) {
      setAuthorized(true)
      setStatusMsg(null)
    } else {
      setStatusMsg('Invalid admin key')
    }
  }

  async function triggerPayment() {
    const eventId = `pay_evt_${Date.now()}`
    const res = await fetch('/api/webhooks/payment', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event_id: eventId,
        enrollment_key: enrollmentKey,
        student_name: studentName,
        parent_name: parentName,
        parent_email: parentEmail,
        parent_phone: parentPhone,
      }),
    })
    const data = await res.json()
    setStatusMsg(`Payment webhook: ${JSON.stringify(data)}`)
    await loadState()
  }

  async function grantTrial() {
    const res = await fetch('/api/admin/trials', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        enrollment_key: enrollmentKey,
        student_name: studentName,
        parent_name: parentName,
        parent_email: parentEmail,
        parent_phone: parentPhone,
      }),
    })
    const data = await res.json()
    setStatusMsg(`Trial grant: ${JSON.stringify(data)}`)
    await loadState()
  }

  async function rowAction(id: string, action: 'pause' | 'resume' | 'resend' | 'nudge') {
    const res = await fetch(`/api/admin/onboardings/${id}/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action }),
    })
    const data = await res.json()
    setStatusMsg(`${action}: ${JSON.stringify(data)}`)
    await loadState()
  }

  async function updateClock(payload: Record<string, unknown>) {
    const res = await fetch('/api/admin/clock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    const data = await res.json()
    setStatusMsg(`Clock updated: ${data.effectiveNowIst}`)
    await loadState()
  }

  if (!authorized) {
    return (
      <main className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <form
          onSubmit={handleLogin}
          className="max-w-sm w-full bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-4"
        >
          <h1 className="text-lg font-semibold text-slate-900">Admin Gate</h1>
          <input
            type="password"
            value={adminKey}
            onChange={(e) => setAdminKey(e.target.value)}
            placeholder="Enter ADMIN_ACCESS_KEY"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          {statusMsg && <p className="text-xs text-red-600">{statusMsg}</p>}
          <button
            type="submit"
            className="w-full rounded-lg bg-slate-900 text-white py-2 text-sm font-medium hover:bg-slate-800"
          >
            Unlock Admin Panel
          </button>
        </form>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-slate-50 p-6 max-w-6xl mx-auto space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4 bg-white p-4 rounded-xl border border-slate-200">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">
            Alcovia Onboarding Engine — Admin
          </h1>
          <p className="text-xs text-slate-500">
            Demo Clock (IST):{' '}
            <span className="font-medium text-slate-800">
              {state?.effectiveNowIst ?? 'Loading...'}
            </span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => updateClock({ action: 'set_ist', hour: 21, minute: 55 })}
            className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 bg-white hover:bg-slate-50"
          >
            Set 9:55 PM IST
          </button>
          <button
            onClick={() => updateClock({ action: 'fast_forward', minutes: 240 })}
            className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 bg-white hover:bg-slate-50"
          >
            +4 Hours
          </button>
          <button
            onClick={() => updateClock({ action: 'fast_forward', minutes: 600 })}
            className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 bg-white hover:bg-slate-50"
          >
            +10 Hours
          </button>
          <button
            onClick={() => updateClock({ action: 'reset' })}
            className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 bg-white hover:bg-slate-50"
          >
            Reset Clock
          </button>
          <button
            onClick={loadState}
            className="px-3 py-1.5 text-xs rounded-lg bg-slate-900 text-white hover:bg-slate-800"
          >
            Refresh
          </button>
        </div>
      </header>

      {statusMsg && (
        <div className="bg-indigo-50 border border-indigo-200 text-indigo-900 text-xs p-3 rounded-lg">
          {statusMsg}
        </div>
      )}

      <section className="bg-white p-4 rounded-xl border border-slate-200 space-y-3">
        <h2 className="text-sm font-semibold text-slate-900">
          Trigger Onboarding (Mock Payment or Trial)
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-5 gap-2">
          <input
            value={enrollmentKey}
            onChange={(e) => setEnrollmentKey(e.target.value)}
            placeholder="Enrollment Key"
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
          />
          <input
            value={studentName}
            onChange={(e) => setStudentName(e.target.value)}
            placeholder="Student Name"
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
          />
          <input
            value={parentName}
            onChange={(e) => setParentName(e.target.value)}
            placeholder="Parent Name"
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
          />
          <input
            value={parentEmail}
            onChange={(e) => setParentEmail(e.target.value)}
            placeholder="Parent Email"
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
          />
          <input
            value={parentPhone}
            onChange={(e) => setParentPhone(e.target.value)}
            placeholder="Parent Phone"
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
          />
        </div>
        <div className="flex gap-2">
          <button
            onClick={triggerPayment}
            className="px-3 py-1.5 text-xs rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
          >
            Simulate Payment Webhook
          </button>
          <button
            onClick={grantTrial}
            className="px-3 py-1.5 text-xs rounded-lg bg-indigo-600 text-white hover:bg-indigo-700"
          >
            Grant Trial
          </button>
        </div>
      </section>

      <section className="bg-white p-4 rounded-xl border border-slate-200 space-y-3">
        <h2 className="text-sm font-semibold text-slate-900">
          Pipeline ({state?.onboardings.length ?? 0})
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="text-slate-500 border-b">
              <tr>
                <th className="py-2 pr-4">Student</th>
                <th className="py-2 pr-4">Enrollment Key</th>
                <th className="py-2 pr-4">Source</th>
                <th className="py-2 pr-4">Stage</th>
                <th className="py-2 pr-4">Reminders</th>
                <th className="py-2 pr-4">Attention</th>
                <th className="py-2 pr-4">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {state?.onboardings.map((o) => (
                <tr key={o.id}>
                  <td className="py-2 pr-4 font-medium">{o.student_name}</td>
                  <td className="py-2 pr-4 text-slate-600">{o.enrollment_key}</td>
                  <td className="py-2 pr-4">{o.source}</td>
                  <td className="py-2 pr-4">
                    <span className="px-2 py-0.5 rounded bg-slate-100">{o.stage}</span>
                  </td>
                  <td className="py-2 pr-4">{o.reminder_count}</td>
                  <td className="py-2 pr-4 text-red-600">
                    {o.needs_attention ? o.attention_reason || 'Needs attention' : '—'}
                  </td>
                  <td className="py-2 pr-4 flex flex-wrap gap-1">
                    <button
                      onClick={() => rowAction(o.id, o.is_paused ? 'resume' : 'pause')}
                      className="px-2 py-0.5 rounded border border-slate-300 hover:bg-slate-50"
                    >
                      {o.is_paused ? 'Resume' : 'Pause'}
                    </button>
                    <button
                      onClick={() => rowAction(o.id, 'resend')}
                      className="px-2 py-0.5 rounded border border-slate-300 hover:bg-slate-50"
                    >
                      Resend
                    </button>
                    {o.stage === 'ACTIVE' && (
                      <button
                        onClick={() => rowAction(o.id, 'nudge')}
                        className="px-2 py-0.5 rounded border border-indigo-300 text-indigo-700 hover:bg-indigo-50"
                      >
                        Nudge
                      </button>
                    )}
                    <a
                      href={`/student/${o.id}`}
                      target="_blank"
                      rel="noreferrer"
                      className="px-2 py-0.5 rounded border border-emerald-300 text-emerald-700 hover:bg-emerald-50"
                    >
                      Student App
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="bg-white p-4 rounded-xl border border-slate-200 space-y-3">
        <h2 className="text-sm font-semibold text-slate-900">
          Outbox Jobs ({state?.outboxJobs.length ?? 0})
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="text-slate-500 border-b">
              <tr>
                <th className="py-2 pr-4">Type</th>
                <th className="py-2 pr-4">Channel</th>
                <th className="py-2 pr-4">Recipient</th>
                <th className="py-2 pr-4">Status</th>
                <th className="py-2 pr-4">Attempts</th>
                <th className="py-2 pr-4">Due (UTC)</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {state?.outboxJobs.map((j) => (
                <tr key={j.id}>
                  <td className="py-2 pr-4 font-medium">{j.job_type}</td>
                  <td className="py-2 pr-4">{j.channel}</td>
                  <td className="py-2 pr-4">{j.recipient}</td>
                  <td className="py-2 pr-4">{j.status}</td>
                  <td className="py-2 pr-4">
                    {j.attempts}/{j.max_attempts}
                  </td>
                  <td className="py-2 pr-4 text-slate-500">{j.due_at}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="bg-white p-4 rounded-xl border border-slate-200 space-y-3">
        <h2 className="text-sm font-semibold text-slate-900">
          Notification History ({state?.history.length ?? 0})
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="text-slate-500 border-b">
              <tr>
                <th className="py-2 pr-4">Type</th>
                <th className="py-2 pr-4">Channel</th>
                <th className="py-2 pr-4">Recipient</th>
                <th className="py-2 pr-4">Status</th>
                <th className="py-2 pr-4">Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {state?.history.map((h) => (
                <tr key={h.id}>
                  <td className="py-2 pr-4 font-medium">{h.message_type}</td>
                  <td className="py-2 pr-4">{h.channel}</td>
                  <td className="py-2 pr-4">{h.recipient}</td>
                  <td className="py-2 pr-4">{h.status}</td>
                  <td className="py-2 pr-4 text-slate-600">{h.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  )
}
