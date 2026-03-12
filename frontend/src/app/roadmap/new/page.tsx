'use client';
import { useState } from 'react';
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
  const [goal, setGoal] = useState('');
  const [days, setDays] = useState(30);
  const [difficulty, setDifficulty] = useState('intermediate');
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');

  const generate = async () => {
    if (!goal.trim()) { setError('Please describe your learning goal'); return; }
    setGenerating(true);
    setError('');
    try {
      const result = await roadmapApi.generate({ goal: goal.trim(), time_limit_days: days, difficulty });
      router.push(`/roadmap/${result.roadmap.id}`);
    } catch (e: any) {
      setError(e.message || 'Failed to generate roadmap');
      setGenerating(false);
    }
  };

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
              placeholder="e.g., Learn Python for data science and machine learning, Master React.js from basics to advanced…"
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
              <>
                <span>✨</span>
                <span>Generate Roadmap</span>
              </>
            )}
          </button>

          {generating && (
            <div className="text-center text-white/40 text-sm animate-pulse-soft">
              This may take 10-15 seconds while AI crafts your personalized plan…
            </div>
          )}
        </div>
      </div>
    </AuthGuard>
  );
}
