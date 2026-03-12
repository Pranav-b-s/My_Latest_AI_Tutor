'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import AuthGuard from '../../components/layout/AuthGuard';
import { chatApi } from '../../lib/api';
import Link from 'next/link';

export default function ChatPage() {
  const router = useRouter();
  const [creating, setCreating] = useState(false);

  const createNewChat = async () => {
    setCreating(true);
    try {
      const { session } = await chatApi.createSession({ title: 'New Chat' });
      router.push(`/chat/${session.id}`);
    } catch (e) {
      console.error(e);
      setCreating(false);
    }
  };

  return (
    <AuthGuard>
      <div className="min-h-full flex items-center justify-center p-8">
        <div className="text-center max-w-md">
          <div className="w-20 h-20 rounded-3xl bg-brand-500/20 border border-brand-500/30 flex items-center justify-center mx-auto mb-6">
            <span className="text-4xl">🧑‍🏫</span>
          </div>
          <h1 className="text-2xl font-bold text-white mb-2">AI Tutor Chat</h1>
          <p className="text-white/50 mb-8 leading-relaxed">
            Ask questions about any subject, get step-by-step explanations, or explore new topics with your personal AI tutor.
          </p>
          <button onClick={createNewChat} disabled={creating} className="btn-primary inline-flex items-center gap-2 text-base px-8 py-3">
            {creating ? (
              <><div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> Starting…</>
            ) : (
              <><span>+</span> Start New Chat</>
            )}
          </button>
          <div className="mt-4">
            <Link href="/history" className="text-brand-400 text-sm hover:underline">View chat history →</Link>
          </div>
        </div>
      </div>
    </AuthGuard>
  );
}
