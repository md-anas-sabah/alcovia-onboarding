'use client'

import { useState } from 'react'
import Link from 'next/link'

export default function ParentFormClient({
  token,
  initialStage,
  onboardingId,
}: {
  token: string
  initialStage: string
  onboardingId: string
}) {
  const [school, setSchool] = useState('Delhi Public School')
  const [grade, setGrade] = useState('11th')
  const [studentPhone, setStudentPhone] = useState('+919811112222')
  const [preferredSlot, setPreferredSlot] = useState('Evening (6 PM - 8 PM IST)')
  const [submitted, setSubmitted] = useState(
    initialStage === 'FORM_SUBMITTED' || initialStage === 'ACTIVE'
  )
  const [studentPortalPath, setStudentPortalPath] = useState(
    `/student/${onboardingId}`
  )
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError(null)
    try {
      const res = await fetch('/api/onboarding/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token,
          school,
          grade,
          student_phone: studentPhone,
          preferred_slot: preferredSlot,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || 'Submission failed')
      } else {
        setSubmitted(true)
        if (data.studentPortalPath) {
          setStudentPortalPath(data.studentPortalPath)
        }
      }
    } catch {
      setError('Network error')
    } finally {
      setLoading(false)
    }
  }

  if (submitted) {
    return (
      <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-4 space-y-3">
        <p className="text-sm font-medium text-emerald-900">
          Onboarding form submitted!
        </p>
        <p className="text-xs text-emerald-800">
          APK download links have been queued for the parent and student mobile
          numbers. Follow-ups will run until the student&apos;s first
          authenticated app login.
        </p>
        <Link
          href={studentPortalPath}
          className="inline-block rounded-lg bg-emerald-700 text-white px-4 py-2 text-xs font-medium hover:bg-emerald-800"
        >
          Open Student App Demo (Simulate First Login)
        </Link>
      </div>
    )
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <div>
        <label className="block text-xs font-medium text-slate-700 mb-1">
          School Name
        </label>
        <input
          value={school}
          onChange={(e) => setSchool(e.target.value)}
          required
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
      </div>
      <div>
        <label className="block text-xs font-medium text-slate-700 mb-1">
          Grade
        </label>
        <select
          value={grade}
          onChange={(e) => setGrade(e.target.value)}
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="9th">9th</option>
          <option value="10th">10th</option>
          <option value="11th">11th</option>
          <option value="12th">12th</option>
        </select>
      </div>
      <div>
        <label className="block text-xs font-medium text-slate-700 mb-1">
          Student Mobile Number (optional, receives APK link)
        </label>
        <input
          value={studentPhone}
          onChange={(e) => setStudentPhone(e.target.value)}
          placeholder="+91..."
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
      </div>
      <div>
        <label className="block text-xs font-medium text-slate-700 mb-1">
          Preferred Mentor Slot
        </label>
        <input
          value={preferredSlot}
          onChange={(e) => setPreferredSlot(e.target.value)}
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
      </div>
      {error && <p className="text-xs text-red-600">{error}</p>}
      <button
        type="submit"
        disabled={loading}
        className="w-full rounded-lg bg-slate-900 text-white py-2.5 text-sm font-medium hover:bg-slate-800 disabled:opacity-50"
      >
        {loading ? 'Submitting...' : 'Submit Onboarding Form'}
      </button>
    </form>
  )
}
