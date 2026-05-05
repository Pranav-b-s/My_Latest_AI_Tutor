import Link from 'next/link';

export default function HomePage() {
  return (
    <main className="min-h-screen flex items-center justify-center bg-surface-950 px-6 text-white">
      <div className="w-full max-w-3xl text-center space-y-8">
        <div className="rounded-3xl border border-white/10 bg-surface-card/80 p-10 shadow-2xl shadow-black/20">
          <p className="text-sm uppercase tracking-[0.3em] text-brand-300">AI Tutor</p>
          <h1 className="mt-4 text-5xl font-semibold tracking-tight text-white">Welcome back.</h1>
          <p className="mt-6 text-base leading-8 text-white/70">
            Your personal learning coach is ready. Sign in to access chat tutoring, study roadmaps,
            and progress tracking built for your goals.
          </p>

          <div className="mt-10 flex flex-col sm:flex-row items-center justify-center gap-4">
            <Link href="/login" className="btn-primary">
              Sign in
            </Link>
            <Link href="/dashboard" className="btn-ghost">
              Go to Dashboard
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}