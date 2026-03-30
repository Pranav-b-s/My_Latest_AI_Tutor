'use client';
import { useEffect, useState, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import AuthGuard from '../../../../components/layout/AuthGuard';
import Link from 'next/link';

// ── Types ─────────────────────────────────────────────────────────────────────
interface ExamQuestion {
  id: number;
  type: 'multiple_choice' | 'short_answer';
  question: string;
  options?: string[];
  correct_answer: string;
  marks: number;
  topic: string;
  explanation: string;
}

interface Exam {
  exam_title: string;
  description: string;
  total_marks: number;
  pass_mark: number;
  questions: ExamQuestion[];
}

interface Evaluation {
  id: string;
  roadmap_id: string;
  exam_data: Exam;
  score?: number;
  passed?: boolean;
  report?: Report;
}

interface QuestionResult {
  question_id: number;
  question: string;
  topic: string;
  type: string;
  student_answer: string;
  correct_answer: string;
  marks_awarded: number;
  marks_total: number;
  is_correct: boolean;
  feedback: string;
}

interface Report {
  total_score: number;
  percentage: number;
  passed: boolean;
  grade: string;
  overall_feedback: string;
  strengths: string[];
  areas_for_improvement: string[];
  encouragement: string;
  question_results: QuestionResult[];
  week_performance: Array<{ week: string; topic: string; score_percent: number; comment: string }>;
  recommended_next_steps: string[];
}

// ── Helpers ───────────────────────────────────────────────────────────────────
const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';

function authHeaders(): Record<string, string> {
  const token = typeof window !== 'undefined' ? localStorage.getItem('auth_token') : null;
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

const gradeColor: Record<string, string> = {
  A: 'text-emerald-400', B: 'text-blue-400',
  C: 'text-amber-400',   D: 'text-orange-400', F: 'text-red-400',
};

// ── Progress ring ─────────────────────────────────────────────────────────────
function ScoreRing({ score, passed }: { score: number; passed: boolean }) {
  const r = 52;
  const circ = 2 * Math.PI * r;
  const filled = (score / 100) * circ;
  const color = passed ? '#34d399' : score >= 50 ? '#fbbf24' : '#f87171';

  return (
    <svg width="140" height="140" viewBox="0 0 140 140">
      <circle cx="70" cy="70" r={r} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="12" />
      <circle cx="70" cy="70" r={r} fill="none" stroke={color} strokeWidth="12"
        strokeDasharray={`${filled} ${circ}`}
        strokeLinecap="round"
        transform="rotate(-90 70 70)"
        style={{ transition: 'stroke-dasharray 1s ease' }} />
      <text x="70" y="65" textAnchor="middle" fill="white" fontSize="28" fontWeight="700">{score}</text>
      <text x="70" y="84" textAnchor="middle" fill="rgba(255,255,255,0.4)" fontSize="13">/ 100</text>
    </svg>
  );
}

// ── Week performance bar ──────────────────────────────────────────────────────
function WeekBar({ week, topic, score_percent, comment }: {
  week: string; topic: string; score_percent: number; comment: string;
}) {
  const color = score_percent >= 80 ? 'bg-emerald-500' : score_percent >= 60 ? 'bg-amber-500' : 'bg-red-500';
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-xs">
        <span className="text-white/70 font-medium">{week}</span>
        <span className="text-white/40">{score_percent}%</span>
      </div>
      <div className="h-2 bg-white/[0.06] rounded-full overflow-hidden">
        <div className={`h-full ${color} rounded-full transition-all duration-700`}
          style={{ width: `${score_percent}%` }} />
      </div>
      <p className="text-white/30 text-xs">{comment}</p>
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function RoadmapEvaluationPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();

  const [roadmapGoal, setRoadmapGoal] = useState('');
  const [evaluation, setEvaluation] = useState<Evaluation | null>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');

  // Exam state
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [currentQ, setCurrentQ] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [report, setReport] = useState<Report | null>(null);
  const [view, setView] = useState<'loading' | 'intro' | 'exam' | 'results'>('loading');

  // ── Load roadmap goal + any existing evaluation ───────────────────────────
  useEffect(() => {
    (async () => {
      try {
        const res = await fetch(`${API}/api/roadmap/${id}`, { headers: authHeaders() });
        const data = await res.json();
        if (!res.ok) { router.replace('/roadmap'); return; }
        setRoadmapGoal(data.roadmap.goal);

        // Check for existing evaluation
        const evalRes = await fetch(`${API}/api/progress/roadmaps/${id}/evaluate`, {
          method: 'POST', headers: authHeaders(),
        });
        const evalData = await evalRes.json();

        if (evalRes.ok && evalData.evaluation) {
          setEvaluation(evalData.evaluation);
          if (evalData.evaluation.score != null) {
            setReport(evalData.evaluation.report);
            setView('results');
          } else {
            setView('intro');
          }
        } else {
          setView('intro');
        }
      } catch (e) {
        setError('Failed to load evaluation. Please try again.');
        setView('intro');
      } finally {
        setLoading(false);
      }
    })();
  }, [id, router]);

  const generateEvaluation = useCallback(async () => {
    setGenerating(true);
    setError('');
    try {
      const res = await fetch(`${API}/api/progress/roadmaps/${id}/evaluate`, {
        method: 'POST', headers: authHeaders(),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Generation failed');
      setEvaluation(data.evaluation);
      setView('exam');
    } catch (e: any) {
      setError(e.message || 'Failed to generate evaluation');
    } finally {
      setGenerating(false);
    }
  }, [id]);

  const submitAnswers = useCallback(async () => {
    if (!evaluation) return;
    setSubmitting(true);
    setError('');
    try {
      const res = await fetch(`${API}/api/progress/evaluations/${evaluation.id}/submit`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ answers }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Submission failed');
      setReport(data.report);
      setView('results');
    } catch (e: any) {
      setError(e.message || 'Submission failed');
    } finally {
      setSubmitting(false);
    }
  }, [evaluation, answers]);

  const setAnswer = (qId: number, val: string) =>
    setAnswers(prev => ({ ...prev, [String(qId)]: val }));

  // ── Loading ───────────────────────────────────────────────────────────────
  if (loading) return (
    <AuthGuard>
      <div className="flex flex-col items-center justify-center min-h-[70vh] gap-4">
        <div className="w-10 h-10 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" />
        <p className="text-white/40 text-sm">Preparing your final evaluation…</p>
      </div>
    </AuthGuard>
  );

  const exam = evaluation?.exam_data;
  const questions = exam?.questions || [];
  const q = questions[currentQ];
  const answeredCount = questions.filter(q => answers[String(q.id)]?.trim()).length;
  const allAnswered = answeredCount === questions.length;

  // ── INTRO ─────────────────────────────────────────────────────────────────
  if (view === 'intro') return (
    <AuthGuard>
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="max-w-lg w-full text-center">
          <div className="text-6xl mb-6">🎓</div>
          <h1 className="text-3xl font-bold text-white mb-3">
            Congratulations!
          </h1>
          <p className="text-white/60 mb-2 text-lg">You completed</p>
          <p className="text-brand-400 font-semibold text-xl mb-8 px-4">"{roadmapGoal}"</p>

          <div className="card p-6 mb-8 text-left space-y-3">
            <h2 className="text-white font-semibold mb-4">📋 About this evaluation</h2>
            <div className="flex items-start gap-3 text-sm text-white/60">
              <span className="text-brand-400 text-base">📝</span>
              <span>10 questions covering everything you studied across all weeks</span>
            </div>
            <div className="flex items-start gap-3 text-sm text-white/60">
              <span className="text-amber-400 text-base">⏱</span>
              <span>Mix of multiple choice and short written answers</span>
            </div>
            <div className="flex items-start gap-3 text-sm text-white/60">
              <span className="text-emerald-400 text-base">✅</span>
              <span>Pass mark is 70 out of 100 — AI grades each answer individually</span>
            </div>
            <div className="flex items-start gap-3 text-sm text-white/60">
              <span className="text-purple-400 text-base">📊</span>
              <span>Receive a detailed report with per-question feedback and recommended next steps</span>
            </div>
          </div>

          {error && (
            <div className="mb-4 p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm">
              {error}
            </div>
          )}

          <button
            onClick={evaluation ? () => setView('exam') : generateEvaluation}
            disabled={generating}
            className="btn-primary w-full py-3 text-base flex items-center justify-center gap-2"
          >
            {generating ? (
              <>
                <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                Generating your exam…
              </>
            ) : (
              '🚀 Start Final Evaluation'
            )}
          </button>

          <Link href={`/roadmap/${id}`}
            className="block mt-4 text-white/30 hover:text-white/60 text-sm transition-colors">
            ← Back to roadmap
          </Link>
        </div>
      </div>
    </AuthGuard>
  );

  // ── EXAM ──────────────────────────────────────────────────────────────────
  if (view === 'exam' && exam && q) {
    const progress = ((currentQ + 1) / questions.length) * 100;

    return (
      <AuthGuard>
        <div className="min-h-screen flex items-center justify-center p-6">
          <div className="max-w-2xl w-full">

            {/* Header */}
            <div className="mb-6">
              <div className="flex items-center justify-between mb-1">
                <span className="text-white/50 text-sm">{exam.exam_title}</span>
                <span className="text-white/30 text-sm">{answeredCount}/{questions.length} answered</span>
              </div>
              <div className="h-2 bg-white/[0.06] rounded-full overflow-hidden">
                <div className="h-full bg-brand-500 rounded-full transition-all duration-300"
                  style={{ width: `${progress}%` }} />
              </div>
            </div>

            {/* Question card */}
            <div className="card p-6 mb-4">
              {/* Meta */}
              <div className="flex items-center gap-2 mb-4">
                <span className="badge bg-white/[0.06] text-white/40 text-xs border border-white/[0.08]">
                  Q{currentQ + 1} of {questions.length}
                </span>
                <span className="badge bg-brand-500/10 text-brand-400 text-xs border border-brand-500/15">
                  {q.marks} marks
                </span>
                <span className="badge bg-white/[0.04] text-white/30 text-xs border border-white/[0.06]">
                  {q.topic}
                </span>
              </div>

              <p className="text-white font-medium text-base leading-relaxed mb-6">{q.question}</p>

              {q.type === 'multiple_choice' ? (
                <div className="space-y-3">
                  {q.options?.map(opt => (
                    <button key={opt} onClick={() => setAnswer(q.id, opt)}
                      className={`w-full text-left px-4 py-3.5 rounded-xl text-sm border transition-all duration-150
                        ${answers[String(q.id)] === opt
                          ? 'bg-brand-500/20 border-brand-500/50 text-brand-300 font-medium'
                          : 'bg-white/[0.03] border-white/[0.08] text-white/70 hover:border-white/20 hover:bg-white/[0.06] hover:text-white'
                        }`}>
                      {opt}
                    </button>
                  ))}
                </div>
              ) : (
                <div>
                  <textarea
                    value={answers[String(q.id)] || ''}
                    onChange={e => setAnswer(q.id, e.target.value)}
                    placeholder="Type your answer here. Be as specific as you can — the AI grades on key concepts covered."
                    rows={5}
                    className="w-full bg-white/[0.04] border border-white/[0.1] rounded-xl px-4 py-3 text-white text-sm
                      placeholder:text-white/20 focus:outline-none focus:ring-2 focus:ring-brand-500/40
                      focus:border-brand-500/40 transition-all resize-none leading-relaxed"
                  />
                  <p className="text-white/25 text-xs mt-2">
                    Short answer — aim for 2-4 sentences covering the key points
                  </p>
                </div>
              )}
            </div>

            {/* Question dots navigation */}
            <div className="flex flex-wrap gap-1.5 mb-5 justify-center">
              {questions.map((qq, i) => (
                <button key={qq.id} onClick={() => setCurrentQ(i)}
                  className={`w-7 h-7 rounded-lg text-xs font-medium transition-all border
                    ${i === currentQ
                      ? 'bg-brand-500 border-brand-500 text-white'
                      : answers[String(qq.id)]?.trim()
                        ? 'bg-emerald-500/20 border-emerald-500/30 text-emerald-400'
                        : 'bg-white/[0.04] border-white/[0.08] text-white/40 hover:border-white/20'
                    }`}>
                  {i + 1}
                </button>
              ))}
            </div>

            {/* Nav buttons */}
            <div className="flex items-center gap-3">
              {currentQ > 0 && (
                <button onClick={() => setCurrentQ(q => q - 1)}
                  className="btn-ghost px-4 py-2 text-sm">
                  ← Previous
                </button>
              )}
              <div className="flex-1" />
              {currentQ < questions.length - 1 ? (
                <button onClick={() => setCurrentQ(q => q + 1)}
                  disabled={!answers[String(q.id)]?.trim()}
                  className="btn-primary px-5 py-2 text-sm disabled:opacity-40">
                  Next →
                </button>
              ) : (
                <button onClick={submitAnswers}
                  disabled={!allAnswered || submitting}
                  className="btn-primary px-6 py-2.5 text-sm disabled:opacity-40 flex items-center gap-2">
                  {submitting ? (
                    <>
                      <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      AI is grading…
                    </>
                  ) : (
                    `✓ Submit Exam (${answeredCount}/${questions.length} answered)`
                  )}
                </button>
              )}
            </div>

            {error && (
              <div className="mt-4 p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm">
                {error}
              </div>
            )}
          </div>
        </div>
      </AuthGuard>
    );
  }

  // ── RESULTS ───────────────────────────────────────────────────────────────
  if (view === 'results' && report) {
    const passed = report.passed;
    const grade  = report.grade || 'F';

    return (
      <AuthGuard>
        <div className="p-8 max-w-4xl mx-auto space-y-6">

          {/* Hero score */}
          <div className={`card p-8 flex flex-col md:flex-row items-center gap-8 border
            ${passed ? 'border-emerald-500/20 bg-emerald-500/[0.03]' : 'border-amber-500/20 bg-amber-500/[0.03]'}`}>
            <ScoreRing score={report.percentage} passed={passed} />
            <div className="flex-1 text-center md:text-left">
              <div className="flex items-center gap-3 mb-2 justify-center md:justify-start">
                <span className={`text-5xl font-black ${gradeColor[grade] || 'text-white'}`}>{grade}</span>
                <span className={`text-xl font-bold ${passed ? 'text-emerald-400' : 'text-amber-400'}`}>
                  {passed ? '🎉 Passed!' : '📚 Not Yet'}
                </span>
              </div>
              <p className="text-white/70 mb-3 leading-relaxed">{report.overall_feedback}</p>
              <p className="text-white/40 text-sm italic">"{report.encouragement}"</p>
            </div>
          </div>

          {/* Strengths / Improvements */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="card p-5">
              <h3 className="text-emerald-400 font-semibold mb-3 flex items-center gap-2">
                <span>💪</span> Strengths
              </h3>
              <ul className="space-y-2">
                {report.strengths?.map((s, i) => (
                  <li key={i} className="flex items-start gap-2 text-white/60 text-sm">
                    <span className="text-emerald-400 mt-0.5">✓</span> {s}
                  </li>
                ))}
              </ul>
            </div>
            <div className="card p-5">
              <h3 className="text-amber-400 font-semibold mb-3 flex items-center gap-2">
                <span>📖</span> Areas to Review
              </h3>
              <ul className="space-y-2">
                {report.areas_for_improvement?.map((a, i) => (
                  <li key={i} className="flex items-start gap-2 text-white/60 text-sm">
                    <span className="text-amber-400 mt-0.5">→</span> {a}
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Week-by-week performance */}
          {report.week_performance && report.week_performance.length > 0 && (
            <div className="card p-5">
              <h3 className="text-white font-semibold mb-4">📅 Performance by Week</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {report.week_performance.map((w, i) => (
                  <WeekBar key={i} {...w} />
                ))}
              </div>
            </div>
          )}

          {/* Question-by-question breakdown */}
          <div className="card p-5">
            <h3 className="text-white font-semibold mb-4">📝 Question Breakdown</h3>
            <div className="space-y-3">
              {report.question_results?.map(qr => (
                <div key={qr.question_id}
                  className={`rounded-xl p-4 border text-sm
                    ${qr.is_correct
                      ? 'bg-emerald-500/[0.04] border-emerald-500/[0.12]'
                      : qr.marks_awarded > 0
                        ? 'bg-amber-500/[0.04] border-amber-500/[0.12]'
                        : 'bg-red-500/[0.04] border-red-500/[0.12]'
                    }`}>
                  <div className="flex items-start justify-between gap-3 mb-2">
                    <div className="flex items-start gap-2 flex-1">
                      <span className="flex-shrink-0 mt-0.5">
                        {qr.is_correct ? '✅' : qr.marks_awarded > 0 ? '🟡' : '❌'}
                      </span>
                      <span className="text-white/80 leading-snug">{qr.question}</span>
                    </div>
                    <span className={`flex-shrink-0 text-xs font-semibold px-2 py-0.5 rounded-lg
                      ${qr.is_correct ? 'bg-emerald-500/15 text-emerald-400' : 'bg-red-500/15 text-red-400'}`}>
                      {qr.marks_awarded}/{qr.marks_total}
                    </span>
                  </div>
                  <div className="ml-6 text-xs text-white/40 space-y-0.5">
                    <span className="badge bg-white/[0.04] text-white/30 border border-white/[0.06] mr-1">{qr.topic}</span>
                    {!qr.is_correct && (
                      <>
                        <div>Your answer: <span className="text-white/55">{qr.student_answer}</span></div>
                        <div>Expected: <span className="text-emerald-400/80">{qr.correct_answer}</span></div>
                      </>
                    )}
                    <div className="text-white/35 mt-1">{qr.feedback}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Next steps */}
          {report.recommended_next_steps && report.recommended_next_steps.length > 0 && (
            <div className="card p-5">
              <h3 className="text-white font-semibold mb-3 flex items-center gap-2">
                <span>🚀</span> Recommended Next Steps
              </h3>
              <ol className="space-y-2">
                {report.recommended_next_steps.map((s, i) => (
                  <li key={i} className="flex items-start gap-3 text-sm text-white/60">
                    <span className="w-5 h-5 rounded-full bg-brand-500/20 text-brand-400 text-xs
                      flex items-center justify-center flex-shrink-0 mt-0.5 font-semibold">
                      {i + 1}
                    </span>
                    {s}
                  </li>
                ))}
              </ol>
            </div>
          )}

          {/* CTA */}
          <div className="flex items-center gap-4">
            <Link href={`/roadmap/${id}`}
              className="btn-ghost flex items-center gap-2 text-sm">
              ← Back to Roadmap
            </Link>
            <Link href="/roadmap/new"
              className="btn-primary flex items-center gap-2 text-sm">
              🗺️ Start a New Roadmap
            </Link>
          </div>
        </div>
      </AuthGuard>
    );
  }

  return null;
}