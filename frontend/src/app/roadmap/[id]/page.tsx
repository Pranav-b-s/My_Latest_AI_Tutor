'use client';
import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import AuthGuard from '../../../components/layout/AuthGuard';
import { roadmapApi, progressApi } from '../../../lib/api';
import { Roadmap, RoadmapTask } from '../../../types';
import Link from 'next/link';

const statusConfig: Record<string, { label: string; color: string; bg: string }> = {
  pending:     { label: 'Pending',     color: 'text-white/50',   bg: 'bg-white/5 border-white/10' },
  in_progress: { label: 'In Progress', color: 'text-amber-400',  bg: 'bg-amber-500/10 border-amber-500/20' },
  completed:   { label: 'Done',        color: 'text-emerald-400',bg: 'bg-emerald-500/10 border-emerald-500/20' },
  skipped:     { label: 'Skipped',     color: 'text-white/30',   bg: 'bg-white/[0.03] border-white/5' },
};

const priorityDot: Record<string, string> = {
  high: 'bg-red-400', medium: 'bg-amber-400', low: 'bg-white/30',
};

// ── Per-task quiz modal ───────────────────────────────────────────────────────
interface Quiz {
  id: string;
  task_id: string;
  quiz_data: { quiz_title: string; summary: string; questions: any[] };
  score?: number;
  passed?: boolean;
}

function QuizModal({ quiz, onClose, onResult }: {
  quiz: Quiz;
  onClose: () => void;
  onResult: (score: number, passed: boolean) => void;
}) {
  const questions = quiz.quiz_data.questions;
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [currentQ, setCurrentQ] = useState(0);
  const q = questions[currentQ];
  const allAnswered = questions.every(qq => answers[String(qq.id)]?.trim());
  const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';

  const submit = async () => {
    setSubmitting(true);
    try {
      const token = localStorage.getItem('auth_token');
      const res = await fetch(`${API}/api/roadmap/quizzes/${quiz.id}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ answers }),
      });
      const data = await res.json();
      setResult(data);
      onResult(data.score, data.passed);
    } catch (e) { console.error(e); }
    finally { setSubmitting(false); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(8px)' }}>
      <div className="w-full max-w-xl bg-surface-900 border border-white/10 rounded-2xl overflow-hidden shadow-2xl">
        <div className="p-5 border-b border-white/[0.07] flex items-start justify-between gap-3">
          <div>
            <div className="text-white font-semibold text-sm mb-0.5">{quiz.quiz_data.quiz_title}</div>
            <p className="text-white/40 text-xs">{quiz.quiz_data.summary}</p>
          </div>
          <button onClick={onClose} className="text-white/30 hover:text-white/70 p-1 rounded-lg">✕</button>
        </div>

        {result ? (
          <div className="p-6 text-center">
            <div className={`text-5xl font-black mb-2 ${result.passed ? 'text-emerald-400' : 'text-amber-400'}`}>
              {result.score}%
            </div>
            <p className={`text-sm font-medium mb-4 ${result.passed ? 'text-emerald-400' : 'text-amber-400'}`}>
              {result.passed ? '🎉 Passed!' : '📚 Keep reviewing'}
            </p>
            <p className="text-white/50 text-sm mb-6">{result.evaluation?.feedback_summary}</p>
            <button onClick={onClose} className="btn-primary px-6 py-2.5 text-sm">Done</button>
          </div>
        ) : (
          <div className="p-5">
            <div className="flex items-center gap-3 mb-5">
              <div className="flex-1 h-1.5 bg-white/[0.08] rounded-full overflow-hidden">
                <div className="h-full bg-brand-500 rounded-full transition-all"
                  style={{ width: `${((currentQ + 1) / questions.length) * 100}%` }} />
              </div>
              <span className="text-white/30 text-xs">{currentQ + 1}/{questions.length}</span>
            </div>

            <p className="text-white font-medium text-sm mb-4">{q.question}</p>

            {q.type === 'multiple_choice' ? (
              <div className="space-y-2">
                {q.options?.map((opt: string) => (
                  <button key={opt} onClick={() => setAnswers(p => ({ ...p, [String(q.id)]: opt }))}
                    className={`w-full text-left px-4 py-3 rounded-xl text-sm border transition-all
                      ${answers[String(q.id)] === opt
                        ? 'bg-brand-500/20 border-brand-500/50 text-brand-300'
                        : 'bg-white/[0.03] border-white/[0.08] text-white/70 hover:border-white/20 hover:text-white'
                      }`}>
                    {opt}
                  </button>
                ))}
              </div>
            ) : (
              <textarea value={answers[String(q.id)] || ''}
                onChange={e => setAnswers(p => ({ ...p, [String(q.id)]: e.target.value }))}
                placeholder="Type your answer…" rows={4}
                className="w-full bg-white/[0.04] border border-white/[0.1] rounded-xl px-4 py-3 text-white text-sm
                  placeholder:text-white/20 focus:outline-none focus:ring-2 focus:ring-brand-500/40 resize-none" />
            )}

            <div className="flex items-center gap-3 mt-4">
              {currentQ > 0 && (
                <button onClick={() => setCurrentQ(q => q - 1)} className="btn-ghost text-sm px-4 py-2">← Back</button>
              )}
              <div className="flex-1" />
              {currentQ < questions.length - 1 ? (
                <button onClick={() => setCurrentQ(q => q + 1)}
                  disabled={!answers[String(q.id)]?.trim()}
                  className="btn-primary text-sm px-5 py-2 disabled:opacity-40">Next →</button>
              ) : (
                <button onClick={submit} disabled={!allAnswered || submitting}
                  className="btn-primary text-sm px-5 py-2 disabled:opacity-40">
                  {submitting ? 'Grading…' : '✓ Submit'}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Main ──────────────────────────────────────────────────────────────────────
export default function RoadmapDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [roadmap, setRoadmap] = useState<Roadmap | null>(null);
  const [tasks, setTasks] = useState<RoadmapTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedWeek, setExpandedWeek] = useState<number | null>(1);
  const [updatingTask, setUpdatingTask] = useState<string | null>(null);
  const [activeQuiz, setActiveQuiz] = useState<Quiz | null>(null);
  const [quizScores, setQuizScores] = useState<Record<string, { score: number; passed: boolean }>>({});
  const [justCompleted, setJustCompleted] = useState(false);

  useEffect(() => {
    roadmapApi.get(id)
      .then(({ roadmap, tasks }) => {
        setRoadmap(roadmap);
        setTasks(tasks);
        if (roadmap.progress_percent === 100) setJustCompleted(false); // already completed
        const firstIncomplete = tasks.find(t => t.status !== 'completed' && t.status !== 'skipped');
        if (firstIncomplete) setExpandedWeek(firstIncomplete.week_number);
      })
      .catch(() => router.replace('/roadmap'))
      .finally(() => setLoading(false));
  }, [id, router]);

  const updateTaskStatus = async (taskId: string, status: string) => {
    setUpdatingTask(taskId);
    try {
      const response = await progressApi.updateTask(taskId, { status }) as any;
      setTasks(prev => prev.map(t => t.id === taskId ? { ...t, status: status as any } : t));
      const newPercent = response.progress_percent ?? Math.round(
        (tasks.filter(t => (t.id === taskId ? status : t.status) === 'completed').length / tasks.length) * 100
      );
      setRoadmap(prev => prev ? { ...prev, progress_percent: newPercent } : prev);

      // Show quiz for completed task
      if (status === 'completed' && response?.quiz_available && response?.quiz) {
        setActiveQuiz(response.quiz);
      }

      // Show completion banner when reaching 100%
      if (response?.roadmap_completed) {
        setJustCompleted(true);
        setRoadmap(prev => prev ? { ...prev, progress_percent: 100, status: 'completed' } : prev);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setUpdatingTask(null);
    }
  };

const weeks = [...new Set(tasks?.map(t => t.week_number) ?? [])].sort((a, b) => a - b);  if (loading) return (
    <AuthGuard>
      <div className="flex justify-center items-center min-h-[60vh]">
        <div className="w-6 h-6 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" />
      </div>
    </AuthGuard>
  );
  if (!roadmap) return null;

  const isComplete = roadmap.progress_percent === 100;

  return (
    <AuthGuard>
      {activeQuiz && (
        <QuizModal quiz={activeQuiz} onClose={() => setActiveQuiz(null)}
          onResult={(score, passed) => {
            setQuizScores(prev => ({ ...prev, [activeQuiz.task_id]: { score, passed } }));
          }} />
      )}

      <div className="p-8 max-w-4xl mx-auto">

        {/* ── Completion banner ── */}
        {(isComplete || justCompleted) && (
          <div className="mb-6 rounded-2xl p-6 border border-emerald-500/25 bg-emerald-500/[0.06] flex flex-col sm:flex-row items-center gap-4">
            <div className="text-4xl">🎓</div>
            <div className="flex-1 text-center sm:text-left">
              <div className="text-emerald-400 font-bold text-lg mb-1">Roadmap Complete!</div>
              <p className="text-white/60 text-sm">
                You've finished all tasks in "{roadmap.goal}". Take the final evaluation to see how much you've learned.
              </p>
            </div>
            <Link href={`/roadmap/${id}/evaluate`}
              className="btn-primary flex items-center gap-2 text-sm whitespace-nowrap flex-shrink-0 px-5 py-2.5">
              📝 Take Final Exam
            </Link>
          </div>
        )}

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
                {isComplete && (
                  <span className="badge bg-emerald-500/15 text-emerald-400 border border-emerald-500/20">✓ Completed</span>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2 flex-shrink-0">
              {isComplete && (
                <Link href={`/roadmap/${id}/evaluate`}
                  className="btn-ghost flex items-center gap-1.5 text-sm border border-emerald-500/20 text-emerald-400 hover:bg-emerald-500/10">
                  📝 Exam
                </Link>
              )}
              <Link href={`/roadmap/${id}/chat`} className="btn-primary flex items-center gap-2 text-sm">
                💬 Chat
              </Link>
            </div>
          </div>

          {/* Progress bar */}
          <div className="mt-5 card p-4">
            <div className="flex justify-between text-sm mb-2">
              <span className="text-white/60">Overall Progress</span>
              <span className={`font-semibold ${isComplete ? 'text-emerald-400' : 'text-white'}`}>
                {roadmap.progress_percent}%
              </span>
            </div>
            <div className="h-2 bg-white/[0.08] rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-700 ${isComplete
                  ? 'bg-gradient-to-r from-emerald-500 to-emerald-400'
                  : 'bg-gradient-to-r from-brand-500 to-brand-400'
                }`}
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

        {/* Tasks */}
        <div className="space-y-3">
          {weeks.map(week => {
            const weekTasks = tasks.filter(t => t.week_number === week);
            const weekDone = weekTasks.filter(t => t.status === 'completed').length;
            const isExpanded = expandedWeek === week;

            return (
              <div key={week} className="card overflow-hidden">
                <button onClick={() => setExpandedWeek(isExpanded ? null : week)}
                  className="w-full flex items-center gap-4 p-4 hover:bg-white/[0.02] transition-colors">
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
                      <div className="h-full bg-emerald-500 rounded-full"
                        style={{ width: `${weekTasks.length ? (weekDone / weekTasks.length) * 100 : 0}%` }} />
                    </div>
                    <ChevronIcon className={`w-4 h-4 text-white/30 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                  </div>
                </button>

                {isExpanded && (
                  <div className="border-t border-white/[0.06] divide-y divide-white/[0.04]">
                    {weekTasks.map(task => {
                      const sc = statusConfig[task.status];
                      const qs = quizScores[task.id];
                      return (
                        <div key={task.id} className={`p-4 ${task.status === 'completed' ? 'opacity-70' : ''}`}>
                          <div className="flex items-start gap-3">
                            <div className="mt-0.5">
                              <div className={`w-1.5 h-1.5 rounded-full ${priorityDot[task.priority]}`} />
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
                              <div className="flex items-center gap-2 flex-wrap">
                                {task.estimated_hours && (
                                  <span className="text-white/30 text-xs">⏱ {task.estimated_hours}h</span>
                                )}
                                <span className={`badge border text-xs ${sc.bg} ${sc.color}`}>{sc.label}</span>
                                {qs && (
                                  <span className={`badge text-xs border ${qs.passed
                                    ? 'bg-emerald-500/15 border-emerald-500/20 text-emerald-400'
                                    : 'bg-amber-500/15 border-amber-500/20 text-amber-400'}`}>
                                    Quiz: {qs.score}%
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-1 flex-shrink-0">
                              {(['pending', 'in_progress', 'completed'] as const).map(s => (
                                <button key={s}
                                  onClick={() => updateTaskStatus(task.id, s)}
                                  disabled={task.status === s || updatingTask === task.id}
                                  title={s.replace('_', ' ')}
                                  className={`p-1.5 rounded-lg text-xs transition-all border
                                    ${task.status === s
                                      ? statusConfig[s].bg + ' ' + statusConfig[s].color + ' border-current'
                                      : 'bg-transparent border-white/[0.08] text-white/30 hover:border-white/20 hover:text-white/60'
                                    } disabled:opacity-50`}>
                                  {s === 'pending' ? '○' : s === 'in_progress' ? '◑' : '●'}
                                </button>
                              ))}
                              {task.status === 'completed' && (
                                <button
                                  onClick={async () => {
                                    const token = localStorage.getItem('auth_token');
                                    const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';
                                    const res = await fetch(`${API}/api/roadmap/tasks/${task.id}/quiz`, {
                                      method: 'POST',
                                      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
                                    });
                                    const data = await res.json();
                                    if (data.quiz) setActiveQuiz(data.quiz);
                                  }}
                                  title="Quiz for this task"
                                  className="p-1.5 rounded-lg text-xs border border-brand-500/20 bg-brand-500/10 text-brand-400 hover:bg-brand-500/20 transition-all">
                                  📝
                                </button>
                              )}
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
  return <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><polyline points="6 9 12 15 18 9" /></svg>;
}