'use client';
import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import AuthGuard from '../../../components/layout/AuthGuard';
import { roadmapApi, progressApi } from '../../../lib/api';
import { Roadmap, RoadmapTask } from '../../../types';
import Link from 'next/link';

const statusConfig: Record<string, { label: string; color: string; bg: string }> = {
  pending: { label: 'Pending', color: 'text-white/50', bg: 'bg-white/5 border-white/10' },
  in_progress: { label: 'In Progress', color: 'text-amber-400', bg: 'bg-amber-500/10 border-amber-500/20' },
  completed: { label: 'Done', color: 'text-emerald-400', bg: 'bg-emerald-500/10 border-emerald-500/20' },
  skipped: { label: 'Skipped', color: 'text-white/30', bg: 'bg-white/[0.03] border-white/5' },
};

const priorityDot: Record<string, string> = {
  high: 'bg-red-400', medium: 'bg-amber-400', low: 'bg-white/30',
};

export default function RoadmapDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [roadmap, setRoadmap] = useState<Roadmap | null>(null);
  const [tasks, setTasks] = useState<RoadmapTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedWeek, setExpandedWeek] = useState<number | null>(1);
  const [updatingTask, setUpdatingTask] = useState<string | null>(null);

  useEffect(() => {
    roadmapApi.get(id)
      .then(({ roadmap, tasks }) => {
        setRoadmap(roadmap);
        setTasks(tasks);
        // Auto-expand first incomplete week
        const firstIncomplete = tasks.find(t => t.status !== 'completed' && t.status !== 'skipped');
        if (firstIncomplete) setExpandedWeek(firstIncomplete.week_number);
      })
      .catch(() => router.replace('/roadmap'))
      .finally(() => setLoading(false));
  }, [id, router]);

  const updateTaskStatus = async (taskId: string, status: string) => {
    setUpdatingTask(taskId);
    try {
      await progressApi.updateTask(taskId, { status });
      setTasks(prev => prev.map(t => t.id === taskId ? { ...t, status: status as any } : t));
      // Update progress on roadmap
      const updated = tasks.map(t => t.id === taskId ? { ...t, status } : t);
      const done = updated.filter(t => t.status === 'completed').length;
      setRoadmap(prev => prev ? { ...prev, progress_percent: Math.round((done / updated.length) * 100) } : prev);
    } catch (e) {
      console.error(e);
    } finally {
      setUpdatingTask(null);
    }
  };

  const weeks = [...new Set(tasks.map(t => t.week_number))].sort((a, b) => a - b);

  if (loading) {
    return (
      <AuthGuard>
        <div className="flex justify-center items-center min-h-[60vh]">
          <div className="w-6 h-6 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" />
        </div>
      </AuthGuard>
    );
  }

  if (!roadmap) return null;

  return (
    <AuthGuard>
      <div className="p-8 max-w-4xl mx-auto">
        {/* Header */}
        <div className="mb-6">
          <div className="flex items-start justify-between gap-4">
            <div className="flex-1">
              <h1 className="text-2xl font-bold text-white mb-1 leading-tight">{roadmap.goal}</h1>
              {roadmap.description && <p className="text-white/50 text-sm mb-3">{roadmap.description}</p>}
              <div className="flex items-center gap-2 flex-wrap">
                <span className="badge bg-brand-500/15 text-brand-400 border border-brand-500/20">{roadmap.difficulty_level}</span>
                <span className="badge bg-white/[0.06] text-white/50">{roadmap.time_limit_days} days</span>
                <span className="badge bg-white/[0.06] text-white/50">{tasks.length} tasks</span>
              </div>
            </div>
            <Link href={`/roadmap/${id}/chat`} className="btn-primary flex items-center gap-2 text-sm whitespace-nowrap">
              💬 Chat about this
            </Link>
          </div>

          {/* Progress bar */}
          <div className="mt-5 card p-4">
            <div className="flex justify-between text-sm mb-2">
              <span className="text-white/60">Overall Progress</span>
              <span className="text-white font-semibold">{roadmap.progress_percent}%</span>
            </div>
            <div className="h-2 bg-white/[0.08] rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-brand-500 to-brand-400 rounded-full transition-all duration-700"
                style={{ width: `${roadmap.progress_percent}%` }}
              />
            </div>
            <div className="flex justify-between text-xs text-white/30 mt-2">
              <span>{tasks.filter(t => t.status === 'completed').length} completed</span>
              <span>{tasks.filter(t => t.status === 'in_progress').length} in progress</span>
              <span>{tasks.filter(t => t.status === 'pending').length} remaining</span>
            </div>
          </div>
        </div>

        {/* Week-by-week tasks */}
        <div className="space-y-3">
          {weeks.map(week => {
            const weekTasks = tasks.filter(t => t.week_number === week);
            const weekDone = weekTasks.filter(t => t.status === 'completed').length;
            const isExpanded = expandedWeek === week;

            return (
              <div key={week} className="card overflow-hidden">
                <button
                  onClick={() => setExpandedWeek(isExpanded ? null : week)}
                  className="w-full flex items-center gap-4 p-4 hover:bg-white/[0.02] transition-colors"
                >
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center text-sm font-bold flex-shrink-0
                    ${weekDone === weekTasks.length ? 'bg-emerald-500/20 text-emerald-400' : 'bg-brand-500/15 text-brand-400'}`}>
                    W{week}
                  </div>
                  <div className="flex-1 text-left">
                    <div className="text-white font-medium text-sm">Week {week}</div>
                    <div className="text-white/40 text-xs">{weekDone}/{weekTasks.length} tasks complete</div>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="w-20 h-1.5 bg-white/10 rounded-full overflow-hidden">
                      <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${weekTasks.length ? (weekDone/weekTasks.length)*100 : 0}%` }} />
                    </div>
                    <ChevronIcon className={`w-4 h-4 text-white/30 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                  </div>
                </button>

                {isExpanded && (
                  <div className="border-t border-white/[0.06] divide-y divide-white/[0.04]">
                    {weekTasks.map(task => {
                      const sc = statusConfig[task.status];
                      return (
                        <div key={task.id} className={`p-4 transition-colors ${task.status === 'completed' ? 'opacity-60' : ''}`}>
                          <div className="flex items-start gap-3">
                            <div className="flex items-center gap-2 mt-0.5">
                              <div className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${priorityDot[task.priority]}`} />
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className={`font-medium text-sm mb-0.5 ${task.status === 'completed' ? 'line-through text-white/40' : 'text-white'}`}>
                                {task.task_title}
                              </div>
                              {task.description && (
                                <p className="text-white/40 text-xs leading-relaxed mb-2">{task.description}</p>
                              )}
                              {task.resources && task.resources.length > 0 && (
                                <div className="flex flex-wrap gap-1 mb-2">
                                  {task.resources.map((r, i) => (
                                    <span key={i} className="text-xs px-2 py-0.5 bg-white/[0.05] border border-white/[0.08] rounded-md text-white/50">
                                      📎 {r}
                                    </span>
                                  ))}
                                </div>
                              )}
                              <div className="flex items-center gap-2">
                                {task.estimated_hours && (
                                  <span className="text-white/30 text-xs">⏱ {task.estimated_hours}h</span>
                                )}
                                <span className={`badge border text-xs ${sc.bg} ${sc.color}`}>{sc.label}</span>
                              </div>
                            </div>
                            {/* Status buttons */}
                            <div className="flex items-center gap-1 flex-shrink-0">
                              {(['pending', 'in_progress', 'completed'] as const).map(s => (
                                <button
                                  key={s}
                                  onClick={() => updateTaskStatus(task.id, s)}
                                  disabled={task.status === s || updatingTask === task.id}
                                  title={s.replace('_', ' ')}
                                  className={`p-1.5 rounded-lg text-xs transition-all border
                                    ${task.status === s
                                      ? statusConfig[s].bg + ' ' + statusConfig[s].color + ' border-current'
                                      : 'bg-transparent border-white/[0.08] text-white/30 hover:border-white/20 hover:text-white/60'
                                    } disabled:opacity-50`}
                                >
                                  {s === 'pending' ? '○' : s === 'in_progress' ? '◑' : '●'}
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </AuthGuard>
  );
}

function ChevronIcon({ className }: { className?: string }) {
  return <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><polyline points="6 9 12 15 18 9"/></svg>;
}
