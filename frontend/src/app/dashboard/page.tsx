'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import AuthGuard from '../../components/layout/AuthGuard';
import { useAuth } from '../../lib/auth';
import { progressApi, chatApi } from '../../lib/api';
import Link from 'next/link';

export default function DashboardPage() {
  const { user } = useAuth();
  const router = useRouter();
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    progressApi.getDashboard()
      .then(setStats)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  const startNewChat = async () => {
    const { session } = await chatApi.createSession({ title: 'New Chat' });
    router.push(`/chat/${session.id}`);
  };

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  return (
    <AuthGuard>
      <div className="p-8 max-w-5xl mx-auto">
        {/* Header */}
        <div className="mb-8 animate-slide-up">
          <h1 className="text-3xl font-bold text-white">
            {greeting}, {user?.name?.split(' ')[0]} 👋
          </h1>
          <p className="text-white/50 mt-1">Ready to learn something new today?</p>
        </div>

        {/* Quick Actions */}
        <div className="grid grid-cols-2 gap-4 mb-8">
          <button
            onClick={startNewChat}
            className="card p-6 text-left hover:border-brand-500/30 hover:bg-brand-500/5 transition-all duration-200 group"
          >
            <div className="w-10 h-10 rounded-xl bg-brand-500/20 flex items-center justify-center mb-3 group-hover:bg-brand-500/30 transition-colors">
              <span className="text-xl">💬</span>
            </div>
            <div className="text-white font-semibold mb-1">Start AI Chat</div>
            <div className="text-white/40 text-sm">Ask anything, get expert tutoring</div>
          </button>

          <Link
            href="/roadmap/new"
            className="card p-6 hover:border-emerald-500/30 hover:bg-emerald-500/5 transition-all duration-200 group"
          >
            <div className="w-10 h-10 rounded-xl bg-emerald-500/20 flex items-center justify-center mb-3 group-hover:bg-emerald-500/30 transition-colors">
              <span className="text-xl">🗺️</span>
            </div>
            <div className="text-white font-semibold mb-1">New Roadmap</div>
            <div className="text-white/40 text-sm">Generate a personalized study plan</div>
          </Link>
        </div>

        {/* Stats */}
        {loading ? (
          <div className="grid grid-cols-3 gap-4 mb-8">
            {[1,2,3].map(i => (
              <div key={i} className="card p-5 animate-pulse">
                <div className="h-4 bg-white/5 rounded mb-2 w-1/2" />
                <div className="h-8 bg-white/5 rounded w-1/3" />
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-4 mb-8">
            <StatCard label="Active Roadmaps" value={stats?.roadmaps?.active ?? 0} icon="🎯" color="brand" />
            <StatCard label="Completed Goals" value={stats?.roadmaps?.completed ?? 0} icon="✅" color="emerald" />
            <StatCard label="Chat Sessions" value={stats?.recent_chats?.length ?? 0} icon="💬" color="purple" />
          </div>
        )}

        <div className="grid grid-cols-2 gap-6">
          {/* Recent Roadmaps */}
          <div className="card p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-white font-semibold">Active Roadmaps</h2>
              <Link href="/roadmap" className="text-brand-400 text-sm hover:text-brand-300 transition-colors">View all</Link>
            </div>
            {stats?.roadmaps?.recent?.filter((r: any) => r.status === 'active').length === 0 ? (
              <div className="text-center py-8">
                <div className="text-3xl mb-2">🗺️</div>
                <p className="text-white/40 text-sm">No active roadmaps yet</p>
                <Link href="/roadmap/new" className="text-brand-400 text-sm hover:underline mt-1 inline-block">Create one →</Link>
              </div>
            ) : (
              <div className="space-y-3">
                {stats?.roadmaps?.recent?.filter((r: any) => r.status === 'active').map((r: any) => (
                  <Link
                    key={r.id}
                    href={`/roadmap/${r.id}`}
                    className="block p-3 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.05] transition-colors"
                  >
                    <div className="text-white text-sm font-medium truncate mb-2">{r.goal}</div>
                    <div className="flex items-center gap-2">
                      <div className="flex-1 h-1.5 bg-white/10 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-brand-500 rounded-full transition-all"
                          style={{ width: `${r.progress_percent}%` }}
                        />
                      </div>
                      <span className="text-white/40 text-xs">{r.progress_percent}%</span>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>

          {/* Recent Chats */}
          <div className="card p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-white font-semibold">Recent Chats</h2>
              <Link href="/history" className="text-brand-400 text-sm hover:text-brand-300 transition-colors">View all</Link>
            </div>
            {!stats?.recent_chats?.length ? (
              <div className="text-center py-8">
                <div className="text-3xl mb-2">💬</div>
                <p className="text-white/40 text-sm">No chats yet</p>
                <button onClick={startNewChat} className="text-brand-400 text-sm hover:underline mt-1">Start chatting →</button>
              </div>
            ) : (
              <div className="space-y-2">
                {stats.recent_chats.map((s: any) => (
                  <Link
                    key={s.id}
                    href={`/chat/${s.id}`}
                    className="flex items-center gap-3 p-3 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.05] transition-colors"
                  >
                    <div className="w-8 h-8 rounded-lg bg-brand-500/20 flex items-center justify-center flex-shrink-0 text-sm">💬</div>
                    <div className="flex-1 min-w-0">
                      <div className="text-white text-sm font-medium truncate">{s.title}</div>
                      <div className="text-white/30 text-xs">{new Date(s.updated_at).toLocaleDateString()}</div>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </AuthGuard>
  );
}

function StatCard({ label, value, icon, color }: { label: string; value: number; icon: string; color: string }) {
  const colors: Record<string, string> = {
    brand: 'bg-brand-500/10 border-brand-500/20',
    emerald: 'bg-emerald-500/10 border-emerald-500/20',
    purple: 'bg-purple-500/10 border-purple-500/20',
  };
  return (
    <div className={`card p-5 border ${colors[color]}`}>
      <div className="text-2xl mb-2">{icon}</div>
      <div className="text-3xl font-bold text-white mb-0.5">{value}</div>
      <div className="text-white/50 text-sm">{label}</div>
    </div>
  );
}
