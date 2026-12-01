export default function DashboardLoading() {
  return (
    <main className="mx-auto min-h-screen max-w-6xl animate-pulse px-5 py-6 sm:px-8">
      <div className="h-10 w-32 rounded-xl bg-white/70" />
      <div className="mt-24 h-5 w-40 rounded bg-white/70" />
      <div className="mt-5 h-14 max-w-xl rounded-2xl bg-white/70" />
      <div className="mt-12 grid gap-5 sm:grid-cols-2">
        <div className="h-64 rounded-3xl bg-white/70" />
        <div className="h-64 rounded-3xl bg-white/70" />
      </div>
    </main>
  )
}
