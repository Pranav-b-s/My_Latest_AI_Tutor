'use client';
import { useEffect, useState } from 'react';
import { roadmapApi, progressApi } from '../../lib/api';

export default function DailyCheckIn() {
  const [show, setShow] = useState(false);
  const [roadmaps, setRoadmaps] = useState<any[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [tasks, setTasks] = useState<any[]>([]);
  const [taskStatus, setTaskStatus] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const lastCheck = localStorage.getItem('last_checkin');
    const today = new Date().toDateString();
    if (lastCheck === today) return;

    // Load active roadmaps
    roadmapApi.list().then(d => {
      const active = d.roadmaps.filter((r: any) => r.status === 'active');
      if (active.length === 0) return;
      setRoadmaps(active);
      loadTasksForRoadmap(active[0].id);
      setShow(true);
    }).catch(() => {});
  }, []);

  const loadTasksForRoadmap = async (roadmapId: string) => {
    setLoading(true);
    try {
      const data = await roadmapApi.get(roadmapId);
      // Show today's pending/in_progress tasks
      const todayTasks = data.tasks.filter((t: any) =>
        t.status === 'pending' || t.status === 'in_progress'
      ).slice(0, 5);
      setTasks(todayTasks);
      const initial: Record<string, string> = {};
      todayTasks.forEach((t: any) => { initial[t.id] = t.status; });
      setTaskStatus(initial);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async () => {
    setSubmitting(true);
    const roadmap = roadmaps[currentIndex];

    try {
      // Update each task status
      for (const [taskId, status] of Object.entries(taskStatus)) {
        await progressApi.updateTask(taskId, { status });
      }

      // Check for incomplete tasks and get AI adjustment
      const incomplete = Object.entries(taskStatus).filter(([, s]) => s !== 'completed');
      if (incomplete.length > 0) {
        const incompleteNames = tasks
          .filter(t => taskStatus[t.id] !== 'completed')
          .map(t => t.task_title)
          .join(', ');

        await roadmapApi.sendChat(
          roadmap.id,
          `I was unable to complete these tasks today: ${incompleteNames}. Please adjust my roadmap to accommodate this delay and redistribute the remaining work.`
        );
      }

      // Move to next roadmap or finish
      if (currentIndex < roadmaps.length - 1) {
        setCurrentIndex(prev => prev + 1);
        loadTasksForRoadmap(roadmaps[currentIndex + 1].id);
      } else {
        localStorage.setItem('last_checkin', new Date().toDateString());
        setDone(true);
        setTimeout(() => setShow(false), 2000);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSkip = () => {
    localStorage.setItem('last_checkin', new Date().toDateString());
    setShow(false);
  };

  if (!show) return null;

  const roadmap = roadmaps[currentIndex];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="w-full max-w-md mx-4 bg-surface-900 border border-white/[0.08] rounded-2xl shadow-2xl overflow-hidden">

        {/* Header */}
        <div className="p-6 border-b border-white/[0.06]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-brand-500/20 border border-brand-500/30 flex items-center justify-center text-xl">
              📋
            </div>
            <div>
              <h2 className="text-white font-bold text-base">Daily Check-in</h2>
              <p className="text-white/40 text-xs mt-0.5">
                {roadmap?.goal} · {currentIndex + 1}/{roadmaps.length}
              </p>
            </div>
          </div>
        </div>

        {done ? (
          <div className="p-8 text-center">
            <div className="text-4xl mb-3">🎉</div>
            <p className="text-white font-semibold">Great job checking in!</p>
            <p className="text-white/40 text-sm mt-1">Your roadmap has been updated.</p>
          </div>
        ) : loading ? (
          <div className="p-8 flex justify-center">
            <div className="w-6 h-6 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : (
          <>
            <div className="p-6">
              <p className="text-white/60 text-sm mb-4">
                Which tasks did you complete today?
              </p>

              {tasks.length === 0 ? (
                <div className="text-center py-4">
                  <p className="text-white/40 text-sm">No pending tasks for this roadmap!</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {tasks.map(task => (
                    <div key={task.id} className="p-3 bg-white/[0.03] border border-white/[0.06] rounded-xl">
                      <div className="flex items-center gap-3">
                        <div className="flex gap-1.5">
                          {/* Completed */}
                          <button
                            onClick={() => setTaskStatus(prev => ({ ...prev, [task.id]: 'completed' }))}
                            className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-all border
                              ${taskStatus[task.id] === 'completed'
                                ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-400'
                                : 'bg-white/[0.04] border-white/[0.08] text-white/40 hover:text-white'
                              }`}
                          >
                            ✓ Done
                          </button>
                          {/* In progress */}
                          <button
                            onClick={() => setTaskStatus(prev => ({ ...prev, [task.id]: 'in_progress' }))}
                            className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-all border
                              ${taskStatus[task.id] === 'in_progress'
                                ? 'bg-amber-500/20 border-amber-500/40 text-amber-400'
                                : 'bg-white/[0.04] border-white/[0.08] text-white/40 hover:text-white'
                              }`}
                          >
                            ⏳ Partial
                          </button>
                          {/* Skipped */}
                          <button
                            onClick={() => setTaskStatus(prev => ({ ...prev, [task.id]: 'pending' }))}
                            className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-all border
                              ${taskStatus[task.id] === 'pending'
                                ? 'bg-red-500/20 border-red-500/40 text-red-400'
                                : 'bg-white/[0.04] border-white/[0.08] text-white/40 hover:text-white'
                              }`}
                          >
                            ✗ Not done
                          </button>
                        </div>
                      </div>
                      <p className="text-white text-sm font-medium mt-2">{task.task_title}</p>
                      {task.description && (
                        <p className="text-white/40 text-xs mt-0.5 truncate">{task.description}</p>
                      )}
                      <div className="flex items-center gap-2 mt-1">
                        <span className="text-white/30 text-xs">Week {task.week_number}</span>
                        {task.estimated_hours && (
                          <span className="text-white/30 text-xs">⏱ {task.estimated_hours}h</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="p-4 border-t border-white/[0.06] flex gap-3">
              <button
                onClick={handleSkip}
                className="flex-1 py-2.5 rounded-xl border border-white/[0.08] text-white/50 text-sm hover:text-white hover:bg-white/[0.04] transition-all"
              >
                Remind me later
              </button>
              <button
                onClick={handleSubmit}
                disabled={submitting}
                className="flex-1 btn-primary py-2.5 text-sm flex items-center justify-center gap-2"
              >
                {submitting ? (
                  <><div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> Saving…</>
                ) : (
                  <>{currentIndex < roadmaps.length - 1 ? 'Next Roadmap →' : 'Submit & Update'}</>
                )}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}