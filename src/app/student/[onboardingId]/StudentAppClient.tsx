'use client'

import { useState } from 'react'
import {
  BranchingRule,
  QuestionItem,
  getVisibleQuestions,
} from '@/lib/questionnaire'

export default function StudentAppClient({
  onboardingId,
  studentName,
  initialLoggedIn,
  questions,
  rules,
  initialAnswers,
  initialCompleted,
}: {
  onboardingId: string
  studentName: string
  initialLoggedIn: boolean
  questions: QuestionItem[]
  rules: BranchingRule[]
  initialAnswers: Record<string, string>
  initialCompleted: boolean
}) {
  const [loggedIn, setLoggedIn] = useState(initialLoggedIn)
  const [answers, setAnswers] = useState<Record<string, string>>(initialAnswers)
  const [completed, setCompleted] = useState(initialCompleted)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const visibleQuestions = getVisibleQuestions(questions, rules, answers)

  async function handleLogin() {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch('/api/student/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ onboardingId }),
      })
      if (res.ok) {
        setLoggedIn(true)
      } else {
        const d = await res.json()
        setError(d.error || 'Login failed')
      }
    } finally {
      setLoading(false)
    }
  }

  async function handleSubmitQuestionnaire(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError(null)
    try {
      const res = await fetch('/api/student/questionnaire', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ onboardingId, answers }),
      })
      if (res.ok) {
        setCompleted(true)
      } else {
        const d = await res.json()
        setError(d.error || 'Failed to save questionnaire')
      }
    } finally {
      setLoading(false)
    }
  }

  if (!loggedIn) {
    return (
      <div className="space-y-4">
        <p className="text-sm text-slate-600">
          Tap below to simulate installing the Alcovia APK and completing your{' '}
          <span className="font-medium text-slate-900">
            first authenticated login
          </span>
          .
        </p>
        {error && <p className="text-xs text-red-600">{error}</p>}
        <button
          onClick={handleLogin}
          disabled={loading}
          className="w-full rounded-xl bg-indigo-600 text-white py-3 text-sm font-semibold hover:bg-indigo-700 disabled:opacity-50"
        >
          {loading ? 'Authenticating...' : `Log In as ${studentName}`}
        </button>
      </div>
    )
  }

  if (completed) {
    return (
      <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 space-y-2">
        <p className="text-sm font-semibold text-emerald-900">
          Onboarding Complete!
        </p>
        <p className="text-xs text-emerald-800">
          {studentName} is now ACTIVE in the Alcovia app and adaptive
          questionnaire responses are saved.
        </p>
      </div>
    )
  }

  return (
    <form onSubmit={handleSubmitQuestionnaire} className="space-y-4">
      <div className="rounded-lg bg-indigo-50 border border-indigo-200 p-3 text-xs text-indigo-900">
        First login recorded! Complete your adaptive onboarding questions:
      </div>

      {visibleQuestions.map((q) => (
        <div key={q.id} className="space-y-1.5">
          <label className="block text-xs font-medium text-slate-800">
            {q.text}
          </label>
          {q.type === 'single_choice' && q.options ? (
            <div className="flex flex-wrap gap-2">
              {q.options.map((opt) => {
                const selected = answers[q.id] === opt
                return (
                  <button
                    type="button"
                    key={opt}
                    onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: opt }))}
                    className={`px-3 py-1.5 rounded-lg text-xs border ${
                      selected
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {opt}
                  </button>
                )
              })}
            </div>
          ) : (
            <input
              value={answers[q.id] || ''}
              onChange={(e) =>
                setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
              }
              required
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          )}
        </div>
      ))}

      {error && <p className="text-xs text-red-600">{error}</p>}
      <button
        type="submit"
        disabled={loading}
        className="w-full rounded-xl bg-slate-900 text-white py-2.5 text-sm font-medium hover:bg-slate-800 disabled:opacity-50"
      >
        {loading ? 'Saving...' : 'Complete Onboarding'}
      </button>
    </form>
  )
}
