'use client';
import { useEffect, useState } from 'react';
import AuthGuard from '../../components/layout/AuthGuard';
import { roadmapApi } from '../../lib/api';
import { Roadmap } from '../../types';
import Link from 'next/link';

const difficultyColors: Record<string, string> = {
  beginner: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/20',
  intermediate: 'bg-amber-500/15 text-amber-400 border-amber-500/20',
  advanced: 'bg-red-500/15 text-red-400 border-red-500/20',
};

const statusColors: Record<string, string> = {
  active: 'bg-brand-500/15 text-brand-400',
  completed: 'bg-emerald-500/15 text-emerald-400',
  paused: 'bg-amber-500/15 text-amber-400',
  abandoned: 'bg-white/10 text-white/40',
};

export default function RoadmapListPage() {
  const [roadmaps, setRoadmaps] = useState<Roadmap[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    roadmapApi.list()
      .then(d => setRoadmaps(d.roadmaps))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  const deleteRoadmap = async (id: string, e: React.MouseEvent) => {
    e.preventDefault();
    if (!confirm('Delete this roadmap and all its tasks?')) return;
    await roadmapApi.delete(id);
    setRoadmaps(prev => prev.filter(r => r.id !== id));
  };

  return (
    <AuthGuard>
      <div className="p-8 max-w-5xl mx-auto">
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-2xl font-bold text-white">Study Roadmaps</h1>
            <p className="text-white/50 mt-1">{roadmaps.length} roadmap{roadmaps.length !== 1 ? 's' : ''}</p>
          </div>
          <Link href="/roadmap/new" className="btn-primary flex items-center gap-2">
            <span>+</span> New Roadmap
          </Link>
        </div>

        {loading ? (
          <div className="grid grid-cols-2 gap-4">
            {[1,2,3,4].map(i => (
              <div key={i} className="card p-5 animate-pulse">
                <div className="h-5 bg-white/5 rounded w-3/4 mb-3" />
                <div className="h-3 bg-white/5 rounded w-full mb-2" />
                <div className="h-2 bg-white/5 rounded w-1/2" />
              </div>
            ))}
          </div>
        ) : roadmaps.length === 0 ? (
          <div className="text-center py-20">
            <div className="text-5xl mb-4">🗺️</div>
            <h2 className="text-white text-xl font-semibold mb-2">No roadmaps yet</h2>
            <p className="text-white/40 mb-6">Create your first AI-powered study plan</p>
            <Link href="/roadmap/new" className="btn-primary inline-flex items-center gap-2">
              <span>+</span> Create Roadmap
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-4">
            {roadmaps.map(r => (
              <Link
                key={r.id}
                href={`/roadmap/${r.id}`}
                className="card p-5 hover:border-white/[0.12] transition-all duration-200 group relative"
              >
                <div className="flex items-start justify-between gap-2 mb-3">
                  <h3 className="text-white font-semibold text-sm leading-snug flex-1">{r.goal}</h3>
                  <button
                    onClick={(e) => deleteRoadmap(r.id, e)}
                    className="opacity-0 group-hover:opacity-100 p-1 rounded-lg hover:bg-red-500/15 text-white/30 hover:text-red-400 transition-all"
                  >
                    <TrashIcon />
                  </button>
                </div>

                {r.description && (
                  <p className="text-white/40 text-xs mb-3 line-clamp-2 leading-relaxed">{r.description}</p>
                )}

                <div className="flex items-center gap-2 mb-4">
                  <span className={`badge border text-xs ${difficultyColors[r.difficulty_level]}`}>
                    {r.difficulty_level}
                  </span>
                  <span className={`badge text-xs ${statusColors[r.status]}`}>
                    {r.status}
                  </span>
                  <span className="text-white/30 text-xs ml-auto">{r.time_limit_days}d</span>
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-white/40">Progress</span>
                    <span className="text-white/60 font-medium">{r.progress_percent}%</span>
                  </div>
                  <div className="h-1.5 bg-white/[0.08] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-brand-500 rounded-full transition-all duration-500"
                      style={{ width: `${r.progress_percent}%` }}
                    />
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </AuthGuard>
  );
}

function TrashIcon() {
  return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>;
}
