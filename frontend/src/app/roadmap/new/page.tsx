'use client';
import { useState, useRef, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import AuthGuard from '../../../components/layout/AuthGuard';
import { roadmapApi } from '../../../lib/api';

const DIFFICULTY_OPTIONS = [
  { value: 'beginner', label: 'Beginner', desc: 'Starting from scratch', emoji: '🌱' },
  { value: 'intermediate', label: 'Intermediate', desc: 'Some prior knowledge', emoji: '🌿' },
  { value: 'advanced', label: 'Advanced', desc: 'Experienced learner', emoji: '🌳' },
];

const DURATION_OPTIONS = [
  { value: 7, label: '1 Week' },
  { value: 14, label: '2 Weeks' },
  { value: 30, label: '1 Month' },
  { value: 60, label: '2 Months' },
  { value: 90, label: '3 Months' },
];

export default function NewRoadmapPage() {
  const router = useRouter();

  // Form state
  const [goal, setGoal] = useState('');
  const [days, setDays] = useState(30);
  const [difficulty, setDifficulty] = useState('intermediate');
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');

  // Preview state
  const [roadmapData, setRoadmapData] = useState<any>(null);
  const [tasks, setTasks] = useState<any[]>([]);

  // Chat state
  const [chatMessages, setChatMessages] = useState<{ role: string; content: string }[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages]);

  const generate = async () => {
    if (!goal.trim()) { setError('Please describe your learning goal'); return; }
    setGenerating(true);
    setError('');
    try {
      const result = await roadmapApi.generate({ goal: goal.trim(), time_limit_days: days, difficulty });
      setRoadmapData(result.roadmap);
      setTasks(result.tasks || []);
      setChatMessages([{
        role: 'assistant',
        content: `I have generated your roadmap for "${goal}"! It has ${result.total_tasks} tasks over ${days} days. You can ask me to adjust the difficulty, add more tasks, change focus areas, or modify anything else. When you are happy with it, click Confirm & Start!`
      }]);
    } catch (e: any) {
      setError(e.message || 'Failed to generate roadmap');
    } finally {
      setGenerating(false);
    }
  };
  
  const sendChatMessage = async () => {
    const text = chatInput.trim();
    if (!text || chatLoading || !roadmapData) return;
  
    setChatInput('');
    setChatMessages(prev => [...prev, { role: 'user', content: text }]);
    setChatLoading(true);
  
    try {
      const result = await roadmapApi.sendChat(roadmapData.id, text);
      setChatMessages(prev => [...prev, { role: 'assistant', content: result.message }]);
  
      if (result.updated_tasks && result.updated_tasks.length > 0) {
        setTasks(result.updated_tasks);
      }
      // Update difficulty label if changed
      if (result.difficulty) {
        setDifficulty(result.difficulty);
      }
    } catch (e: any) {
      setChatMessages(prev => [...prev, {
        role: 'assistant',
        content: 'Sorry, I had trouble responding. Please try again.'
      }]);
    } finally {
      setChatLoading(false);
    }
  };
  const confirmRoadmap = async () => {
    if (!roadmapData) return;
    setConfirming(true);
    router.push(`/roadmap/${roadmapData.id}`);
  };

  const resetForm = () => {
    setRoadmapData(null);
    setTasks([]);
    setChatMessages([]);
    setGoal('');
    setError('');
  };

  // Group tasks by week
  const tasksByWeek: Record<number, any[]> = {};
  tasks.forEach(t => {
    const w = t.week_number || 1;
    if (!tasksByWeek[w]) tasksByWeek[w] = [];
    tasksByWeek[w].push(t);
  });

  const priorityColor: Record<string, string> = {
    high: 'text-red-400 bg-red-500/10 border-red-500/20',
    medium: 'text-amber-400 bg-amber-500/10 border-amber-500/20',
    low: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20',
  };

  if (roadmapData) {
    return (
      <AuthGuard>
        <div className="flex h-screen overflow-hidden">

          {/* Left: Roadmap Preview */}
          <div className="flex-1 overflow-y-auto p-6 border-r border-white/[0.06]">
            <div className="max-w-2xl mx-auto">
              {/* Header */}
              <div className="flex items-center gap-3 mb-6">
                <button onClick={resetForm} className="text-white/40 hover:text-white transition-colors p-1">
                  <BackIcon />
                </button>
                <div className="flex-1">
                  <h1 className="text-white font-bold text-lg">{roadmapData.goal}</h1>
                  <p className="text-white/40 text-xs mt-0.5">
                    {days} days · {difficulty} · {tasks.length} tasks
                  </p>
                </div>
                <button
                  onClick={confirmRoadmap}
                  disabled={confirming}
                  className="btn-primary px-5 py-2.5 flex items-center gap-2 text-sm font-semibold"
                >
                  {confirming ? (
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <><span>✅</span> Confirm & Start</>
                  )}
                </button>
              </div>

              {/* Description */}
              {roadmapData.description && (
                <div className="card p-4 mb-4 bg-brand-500/5 border-brand-500/20">
                  <p className="text-white/70 text-sm leading-relaxed">{roadmapData.description}</p>
                </div>
              )}

              {/* Tasks by week */}
              <div className="space-y-4">
                {Object.entries(tasksByWeek).map(([week, weekTasks]) => (
                  <div key={week} className="card p-4">
                    <div className="flex items-center gap-2 mb-3">
                      <div className="w-6 h-6 rounded-lg bg-brand-500/20 border border-brand-500/30 flex items-center justify-center">
                        <span className="text-brand-400 text-xs font-bold">{week}</span>
                      </div>
                      <h3 className="text-white font-semibold text-sm">Week {week}</h3>
                      <span className="text-white/30 text-xs">{weekTasks.length} tasks</span>
                    </div>
                    <div className="space-y-2">
                      {weekTasks.map((task, i) => (
                        <div key={i} className="flex items-start gap-3 p-3 bg-white/[0.03] rounded-xl border border-white/[0.05]">
                          <div className="w-1.5 h-1.5 rounded-full bg-white/30 mt-2 flex-shrink-0" />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-white text-sm font-medium">{task.task_title}</span>
                              <span className={`text-xs px-2 py-0.5 rounded-full border ${priorityColor[task.priority] || priorityColor.medium}`}>
                                {task.priority}
                              </span>
                            </div>
                            {task.description && (
                              <p className="text-white/50 text-xs mt-0.5 leading-relaxed">{task.description}</p>
                            )}
                            <div className="flex items-center gap-3 mt-1">
                              {task.estimated_hours && (
                                <span className="text-white/30 text-xs">⏱ {task.estimated_hours}h</span>
                              )}
                              {task.resources?.length > 0 && (
                                <span className="text-white/30 text-xs">📚 {task.resources.length} resources</span>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              {/* Bottom confirm button */}
              <div className="mt-6 pb-6">
                <button
                  onClick={confirmRoadmap}
                  disabled={confirming}
                  className="btn-primary w-full py-3.5 text-base flex items-center justify-center gap-3"
                >
                  {confirming ? (
                    <><div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" /> Starting roadmap…</>
                  ) : (
                    <><span>✅</span> Confirm & Start Roadmap</>
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* Right: Chat */}
          <div className="w-96 flex flex-col bg-surface-900/50">
            <div className="p-4 border-b border-white/[0.06]">
              <h2 className="text-white font-semibold text-sm">💬 Modify with AI</h2>
              <p className="text-white/40 text-xs mt-0.5">Ask me to adjust your roadmap</p>
            </div>

            {/* Chat messages */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {chatMessages.map((msg, i) => (
                <div key={i} className={`flex gap-2 ${msg.role === 'user' ? 'flex-row-reverse' : ''}`}>
                  <div className={`w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 text-xs
                    ${msg.role === 'user' ? 'bg-brand-500/30 border border-brand-500/40' : 'bg-white/[0.07] border border-white/[0.1]'}`}>
                    {msg.role === 'user' ? '👤' : '🤖'}
                  </div>
                  <div className={`max-w-[80%] px-3 py-2 rounded-xl text-sm leading-relaxed
                    ${msg.role === 'user'
                      ? 'bg-brand-500/20 border border-brand-500/25 text-white rounded-tr-sm'
                      : 'bg-white/[0.05] border border-white/[0.08] text-white/90 rounded-tl-sm'
                    }`}>
                    {msg.content}
                  </div>
                </div>
              ))}
              {chatLoading && (
                <div className="flex gap-2">
                  <div className="w-7 h-7 rounded-full bg-white/[0.07] border border-white/[0.1] flex items-center justify-center text-xs">🤖</div>
                  <div className="px-3 py-2 rounded-xl bg-white/[0.05] border border-white/[0.08]">
                    <div className="flex gap-1">
                      <div className="w-1.5 h-1.5 rounded-full bg-white/40 animate-bounce" style={{ animationDelay: '0ms' }} />
                      <div className="w-1.5 h-1.5 rounded-full bg-white/40 animate-bounce" style={{ animationDelay: '150ms' }} />
                      <div className="w-1.5 h-1.5 rounded-full bg-white/40 animate-bounce" style={{ animationDelay: '300ms' }} />
                    </div>
                  </div>
                </div>
              )}
              <div ref={bottomRef} />
            </div>

            {/* Suggestion chips */}
            <div className="px-4 py-2 flex gap-2 flex-wrap border-t border-white/[0.06]">
              {['Make it easier', 'Add more resources', 'Focus on practice'].map(s => (
                <button
                  key={s}
                  onClick={() => setChatInput(s)}
                  className="text-xs px-2.5 py-1 rounded-lg bg-white/[0.05] border border-white/[0.08] text-white/50 hover:text-white hover:bg-white/[0.08] transition-all"
                >
                  {s}
                </button>
              ))}
            </div>

            {/* Chat input */}
            <div className="p-4 border-t border-white/[0.06]">
              <div className="flex items-end gap-2 bg-white/[0.04] border border-white/[0.08] rounded-xl px-3 py-2 focus-within:border-brand-500/40 transition-all">
                <textarea
                  value={chatInput}
                  onChange={e => setChatInput(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendChatMessage(); } }}
                  placeholder="Ask me to modify the roadmap…"
                  rows={1}
                  disabled={chatLoading}
                  className="flex-1 bg-transparent text-white placeholder:text-white/30 resize-none outline-none text-sm leading-relaxed py-0.5"
                />
                <button
                  onClick={sendChatMessage}
                  disabled={!chatInput.trim() || chatLoading}
                  className="w-7 h-7 rounded-lg bg-brand-500 hover:bg-brand-600 disabled:opacity-40 flex items-center justify-center transition-all flex-shrink-0"
                >
                  <SendIcon />
                </button>
              </div>
            </div>
          </div>
        </div>
      </AuthGuard>
    );
  }

  return (
    <AuthGuard>
      <div className="p-8 max-w-2xl mx-auto">
        <div className="mb-8">
          <h1 className="text-2xl font-bold text-white">Create Study Roadmap</h1>
          <p className="text-white/50 mt-1">AI will generate a personalized, week-by-week learning plan</p>
        </div>

        <div className="space-y-6">
          {/* Goal */}
          <div className="card p-6">
            <label className="block text-white font-medium text-sm mb-3">What do you want to learn?</label>
            <textarea
              value={goal}
              onChange={e => setGoal(e.target.value)}
              placeholder="e.g., Learn Python for data science, Master React.js from basics to advanced…"
              rows={3}
              className="input resize-none"
            />
            <p className="text-white/30 text-xs mt-2">Be specific for a better roadmap</p>
          </div>

          {/* Duration */}
          <div className="card p-6">
            <label className="block text-white font-medium text-sm mb-3">Timeline</label>
            <div className="grid grid-cols-5 gap-2">
              {DURATION_OPTIONS.map(opt => (
                <button
                  key={opt.value}
                  onClick={() => setDays(opt.value)}
                  className={`py-2.5 rounded-xl text-sm font-medium transition-all border
                    ${days === opt.value
                      ? 'bg-brand-500/20 border-brand-500/40 text-brand-300'
                      : 'bg-white/[0.03] border-white/[0.07] text-white/50 hover:bg-white/[0.06] hover:text-white'
                    }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Difficulty */}
          <div className="card p-6">
            <label className="block text-white font-medium text-sm mb-3">Your current level</label>
            <div className="grid grid-cols-3 gap-3">
              {DIFFICULTY_OPTIONS.map(opt => (
                <button
                  key={opt.value}
                  onClick={() => setDifficulty(opt.value)}
                  className={`p-4 rounded-xl text-left transition-all border
                    ${difficulty === opt.value
                      ? 'bg-brand-500/15 border-brand-500/35 text-white'
                      : 'bg-white/[0.03] border-white/[0.07] text-white/60 hover:bg-white/[0.05] hover:text-white'
                    }`}
                >
                  <div className="text-xl mb-1">{opt.emoji}</div>
                  <div className="font-medium text-sm">{opt.label}</div>
                  <div className="text-xs opacity-60 mt-0.5">{opt.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {error && (
            <div className="px-4 py-3 bg-red-500/10 border border-red-500/20 rounded-xl text-red-400 text-sm">
              {error}
            </div>
          )}

          <button onClick={generate} disabled={generating || !goal.trim()} className="btn-primary w-full py-3.5 text-base flex items-center justify-center gap-3">
            {generating ? (
              <>
                <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                <span>AI is creating your roadmap…</span>
              </>
            ) : (
              <><span>✨</span><span>Generate Roadmap</span></>
            )}
          </button>

          {generating && (
            <div className="text-center text-white/40 text-sm animate-pulse">
              This may take 10-15 seconds while AI crafts your personalized plan…
            </div>
          )}
        </div>
      </div>
    </AuthGuard>
  );
}

function SendIcon() {
  return <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>;
}
function BackIcon() {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6"/></svg>;
}