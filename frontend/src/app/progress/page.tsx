'use client';
import { useEffect, useState } from 'react';
import AuthGuard from '../../components/layout/AuthGuard';
import { roadmapApi, progressApi } from '../../lib/api';
import { Roadmap } from '../../types';
import Link from 'next/link';

export default function ProgressPage() {
  const [roadmaps, setRoadmaps] = useState<Roadmap[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [stats, setStats] = useState<any>(null);
  const [suggestion, setSuggestion] = useState<any>(null);
  const [loadingStats, setLoadingStats] = useState(false);
  const [loadingSuggestion, setLoadingSuggestion] = useState(false);

  useEffect(() => {
    roadmapApi.list().then(d => {
      const active = d.roadmaps.filter((r: Roadmap) => r.status === 'active');
      setRoadmaps(active);
      if (active.length > 0) setSelected(active[0].id);
    }).catch(console.error);
  }, []);

  useEffect(() => {
    if (!selected) return;
    setLoadingStats(true);
    setSuggestion(null);
    progressApi.getRoadmapStats(selected)
      .then(setStats)
      .catch(console.error)
      .finally(() => setLoadingStats(false));
  }, [selected]);

  const getSuggestions = async () => {
    if (!selected) return;
    setLoadingSuggestion(true);
    try {
      const data = await progressApi.getSuggestions(selected);
      setSuggestion(data.suggestion);
    } catch (e) {
      console.error(e);
    } finally {
      setLoadingSuggestion(false);
    }
  };

  return (
    <AuthGuard>
      <div className="p-8 max-w-5xl mx-auto">
        <div className="mb-8">
          <h1 className="text-2xl font-bold text-white">Progress Tracker</h1>
          <p className="text-white/50 mt-1">Track your learning journey across all roadmaps</p>
        </div>

        {roadmaps.length === 0 ? (
          <div className="text-center py-20">
            <div className="text-5xl mb-4">📊</div>
            <h2 className="text-white text-xl font-semibold mb-2">No active roadmaps</h2>
            <p className="text-white/40 mb-6">Create a roadmap to start tracking your progress</p>
            <Link href="/roadmap/new" className="btn-primary inline-flex items-center gap-2">
              <span>+</span> Create Roadmap
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-6">

            {/* Sidebar: roadmap picker */}
            <div className="space-y-2">
              <p className="text-white/50 text-xs font-medium uppercase tracking-wider mb-3">Active Roadmaps</p>
              {roadmaps.map(r => (
                <button
                  key={r.id}
                  onClick={() => setSelected(r.id)}
                  className={`w-full text-left p-3 rounded-xl border transition-all
                    ${selected === r.id
                      ? 'bg-brand-500/15 border-brand-500/30 text-white'
                      : 'bg-white/[0.03] border-white/[0.06] text-white/60 hover:bg-white/[0.05] hover:text-white'
                    }`}
                >
                  <div className="text-sm font-medium truncate mb-1">{r.goal}</div>
                  <div className="flex items-center gap-2">
                    <div className="flex-1 h-1 bg-white/10 rounded-full">
                      <div className="h-full bg-brand-500 rounded-full" style={{ width: `${r.progress_percent}%` }} />
                    </div>
                    <span className="text-xs text-white/40">{r.progress_percent}%</span>
                  </div>
                </button>
              ))}
            </div>

            {/* Main content */}
            <div className="col-span-2 space-y-4">
              {loadingStats ? (
                <div className="flex justify-center py-12">
                  <div className="w-6 h-6 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" />
                </div>
              ) : stats ? (
                <>
                  {/* Stats grid */}
                  <div className="grid grid-cols-4 gap-3">
                    {[
                      { label: 'Total', value: stats.stats.total_tasks, color: 'text-white', bg: 'bg-white/5' },
                      { label: 'Done', value: stats.stats.completed, color: 'text-emerald-400', bg: 'bg-emerald-500/10' },
                      { label: 'Doing', value: stats.stats.in_progress, color: 'text-amber-400', bg: 'bg-amber-500/10' },
                      { label: 'Left', value: stats.stats.pending, color: 'text-white/50', bg: 'bg-white/[0.03]' },
                    ].map(s => (
                      <div key={s.label} className={`card p-4 text-center ${s.bg}`}>
                        <div className={`text-2xl font-bold ${s.color}`}>{s.value}</div>
                        <div className="text-white/40 text-xs mt-0.5">{s.label}</div>
                      </div>
                    ))}
                  </div>

                  {/* Overall progress bar */}
                  <div className="card p-4">
                    <div className="flex justify-between text-sm mb-2">
                      <span className="text-white/60">Overall Progress</span>
                      <span className="text-white font-semibold">{stats.stats.progress_percent}%</span>
                    </div>
                    <div className="h-2 bg-white/[0.08] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-brand-500 to-brand-400 rounded-full transition-all duration-700"
                        style={{ width: `${stats.stats.progress_percent}%` }}
                      />
                    </div>
                  </div>

                  {/* Week breakdown */}
                  <div className="card p-5">
                    <h3 className="text-white font-semibold text-sm mb-4">Week by Week</h3>
                    <div className="space-y-3">
                      {Object.entries(stats.by_week || {}).map(([week, data]: [string, any]) => {
                        const pct = data.total > 0 ? (data.completed / data.total) * 100 : 0;
                        return (
                          <div key={week} className="flex items-center gap-3">
                            <span className="text-white/40 text-xs w-14 flex-shrink-0">Week {week}</span>
                            <div className="flex-1 h-2 bg-white/[0.08] rounded-full overflow-hidden">
                              <div
                                className="h-full bg-emerald-500 rounded-full transition-all"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <span className="text-white/40 text-xs w-10 text-right flex-shrink-0">
                              {data.completed}/{data.total}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* AI Coach Insights */}
                  <div className="card p-5">
                    <div className="flex items-center justify-between mb-4">
                      <h3 className="text-white font-semibold text-sm">AI Coach Insights</h3>
                      <button
                        onClick={getSuggestions}
                        disabled={loadingSuggestion}
                        className="btn-primary text-xs px-3 py-1.5 flex items-center gap-1.5"
                      >
                        {loadingSuggestion ? (
                          <>
                            <div className="w-3 h-3 border border-white border-t-transparent rounded-full animate-spin" />
                            Analyzing…
                          </>
                        ) : (
                          <><span>✨</span> Get AI Feedback</>
                        )}
                      </button>
                    </div>

                    {suggestion ? (
                      <div className="space-y-3">

                        {/* Overall analysis */}
                        {suggestion.overall_analysis && (
                          <div className="p-4 bg-brand-500/10 border border-brand-500/20 rounded-xl">
                            <p className="text-white/80 text-sm leading-relaxed">
                              {suggestion.overall_analysis}
                            </p>
                            {suggestion.encouragement && (
                              <p className="text-brand-400 text-sm mt-2 font-medium">
                                ✨ {suggestion.encouragement}
                              </p>
                            )}
                          </div>
                        )}

                        {/* Priority tasks */}
                        {suggestion.priority_tasks?.length > 0 && (
                          <div>
                            <h4 className="text-white font-medium text-xs uppercase tracking-wider mb-2">
                              🎯 Priority Tasks
                            </h4>
                            <div className="space-y-2">
                              {suggestion.priority_tasks.map((t: any, i: number) => (
                                <div key={i} className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl">
                                  <div className="flex items-center gap-2 mb-0.5">
                                    <span className="text-xs bg-amber-500/20 text-amber-400 px-2 py-0.5 rounded-full">
                                      Week {t.week_number}
                                    </span>
                                    <span className="text-white text-sm font-medium">{t.task_title}</span>
                                  </div>
                                  <p className="text-amber-400/80 text-xs mt-1">{t.reason}</p>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Suggestions */}
                        {suggestion.suggestions?.length > 0 && (
                          <div>
                            <h4 className="text-white font-medium text-xs uppercase tracking-wider mb-2">
                              💡 Suggestions
                            </h4>
                            <div className="space-y-2">
                              {suggestion.suggestions.map((s: any, i: number) => (
                                <div key={i} className="p-3 bg-white/[0.03] border border-white/[0.06] rounded-xl">
                                  <div className="text-white text-sm font-medium mb-0.5">{s.title}</div>
                                  <p className="text-white/50 text-xs leading-relaxed">{s.description}</p>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Adjusted approach */}
                        {suggestion.adjusted_approach && (
                          <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 rounded-xl">
                            <h4 className="text-emerald-400 font-medium text-xs uppercase tracking-wider mb-1">
                              📚 Adjusted Approach
                            </h4>
                            <p className="text-white/70 text-xs leading-relaxed">
                              {suggestion.adjusted_approach}
                            </p>
                          </div>
                        )}

                      </div>
                    ) : (
                      <p className="text-white/30 text-sm">
                        Click "Get AI Feedback" to receive personalized suggestions based on your progress.
                      </p>
                    )}
                  </div>

                  {/* Action buttons */}
                  <div className="flex gap-3">
                    <Link
                      href={`/roadmap/${selected}`}
                      className="btn-ghost text-sm flex-1 text-center border border-white/[0.08] py-2.5"
                    >
                      View Roadmap →
                    </Link>
                    <Link
                      href={`/roadmap/${selected}/chat`}
                      className="btn-primary text-sm flex-1 text-center py-2.5"
                    >
                      💬 Chat with AI Coach
                    </Link>
                  </div>
                </>
              ) : null}
            </div>
          </div>
        )}
      </div>
    </AuthGuard>
  );
}