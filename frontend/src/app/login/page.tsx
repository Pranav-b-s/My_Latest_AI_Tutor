'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '../../lib/auth';

export default function LoginPage() {
  const { user, login, loading } = useAuth();
  const router = useRouter();
  const googleBtnRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (!loading && user) router.replace('/dashboard');
  }, [user, loading, router]);

  useEffect(() => {
    if (loading || user) return;

    const initGoogle = () => {
      if (!window.google) return;
      window.google.accounts.id.initialize({
        client_id:'59496305686-hsp9vpnq8tl57mmh5a8baj3ij881loor.apps.googleusercontent.com',
        callback: async (response: any) => {
          setIsLoading(true);
          setError('');
          try {
            await login(response.credential);
            router.replace('/dashboard');
          } catch (e: any) {
            setError(e.message || 'Login failed. Please try again.');
          } finally {
            setIsLoading(false);
          }
        },
      });

      if (googleBtnRef.current) {
        window.google.accounts.id.renderButton(googleBtnRef.current, {
          theme: 'filled_black',
          size: 'large',
          text: 'continue_with',
          shape: 'pill',
          width: 300,
        });
      }
    };

    if (window.google) {
      initGoogle();
    } else {
      const interval = setInterval(() => {
        if (window.google) { initGoogle(); clearInterval(interval); }
      }, 100);
      return () => clearInterval(interval);
    }
  }, [loading, user, login, router]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-surface-950 relative overflow-hidden">
      {/* Background effects */}
      <div className="absolute inset-0 pointer-events-none">
        <div className="absolute top-1/4 left-1/2 -translate-x-1/2 w-[600px] h-[600px] rounded-full bg-brand-600/10 blur-[120px]" />
        <div className="absolute bottom-1/4 right-1/4 w-[400px] h-[400px] rounded-full bg-purple-600/8 blur-[100px]" />
        {/* Grid pattern */}
        <div className="absolute inset-0 opacity-[0.03]"
             style={{ backgroundImage: 'linear-gradient(#fff 1px, transparent 1px), linear-gradient(90deg, #fff 1px, transparent 1px)', backgroundSize: '60px 60px' }} />
      </div>

      <div className="relative z-10 w-full max-w-sm mx-auto px-6 animate-slide-up">
        {/* Logo */}
        <div className="text-center mb-10">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-brand-500/20 border border-brand-500/30 mb-5">
            <svg width="32" height="32" viewBox="0 0 32 32" fill="none">
              <path d="M8 24L16 8L24 24" stroke="#6482ff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
              <path d="M10.5 19H21.5" stroke="#6482ff" strokeWidth="2.5" strokeLinecap="round"/>
              <circle cx="16" cy="28" r="2" fill="#3d54fb"/>
            </svg>
          </div>
          <h1 className="text-3xl font-bold text-white mb-2 tracking-tight">AI Tutor</h1>
          <p className="text-white/50 text-sm">Your personal learning coach, powered by AI</p>
        </div>

        {/* Card */}
        <div className="card p-8">
          <h2 className="text-lg font-semibold text-white mb-1">Welcome back</h2>
          <p className="text-white/50 text-sm mb-7">Sign in to continue your learning journey</p>

          {error && (
            <div className="mb-5 px-4 py-3 bg-red-500/10 border border-red-500/20 rounded-xl text-red-400 text-sm">
              {error}
            </div>
          )}

          {isLoading ? (
            <div className="flex items-center justify-center py-3 gap-3 text-white/60">
              <div className="w-5 h-5 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" />
              <span className="text-sm">Signing you in…</span>
            </div>
          ) : (
            <div className="flex justify-center">
              <div ref={googleBtnRef} />
            </div>
          )}

          <div className="mt-7 pt-6 border-t border-white/[0.06]">
            <p className="text-white/30 text-xs text-center leading-relaxed">
              By signing in, you agree to our Terms of Service and Privacy Policy.
              Your learning data is stored securely.
            </p>
          </div>
        </div>

        {/* Features hint */}
        <div className="mt-8 grid grid-cols-3 gap-3 text-center">
          {[
            { icon: '💬', label: 'AI Chat Tutor' },
            { icon: '🗺️', label: 'Study Roadmaps' },
            { icon: '📊', label: 'Track Progress' },
          ].map(f => (
            <div key={f.label} className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.05]">
              <div className="text-xl mb-1">{f.icon}</div>
              <div className="text-white/40 text-xs">{f.label}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

declare global {
  interface Window {
    google: any;
  }
}
