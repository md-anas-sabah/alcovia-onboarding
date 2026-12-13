import Link from 'next/link'

export default function HomePage() {
  return (
    <main className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
      <div className="max-w-md w-full bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-4">
        <h1 className="text-xl font-semibold text-slate-900">
          Alcovia Onboarding & Engagement Engine
        </h1>
        <p className="text-sm text-slate-600">
          Vertical Slice 1: Payment/Trial trigger, transactional outbox, IST
          quiet-hours scheduling, and secure parent onboarding entry.
        </p>
        <Link
          href="/admin"
          className="inline-block rounded-lg bg-slate-900 text-white px-4 py-2 text-sm font-medium hover:bg-slate-800"
        >
          Open Admin Panel
        </Link>
      </div>
    </main>
  )
}
