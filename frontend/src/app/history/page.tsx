'use client';
import { useEffect, useState } from 'react';
import AuthGuard from '../../components/layout/AuthGuard';
import { chatApi } from '../../lib/api';
import { ChatSession } from '../../types';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

export default function HistoryPage() {
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  useEffect(() => {
    chatApi.listSessions()
      .then(d => setSessions(d.sessions))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  const deleteSession = async (id: string, e: React.MouseEvent) => {
    e.preventDefault();
    if (!confirm('Delete this chat session?')) return;
    await chatApi.deleteSession(id);
    setSessions(prev => prev.filter(s => s.id !== id));
  };

  const newChat = async () => {
    const { session } = await chatApi.createSession({ title: 'New Chat' });
    router.push(`/chat/${session.id}`);
  };

  return (
    <AuthGuard>
      <div className="p-8 max-w-4xl mx-auto">
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-2xl font-bold text-white">Chat History</h1>
            <p className="text-white/50 mt-1">{sessions.length} conversation{sessions.length !== 1 ? 's' : ''}</p>
          </div>
          <button onClick={newChat} className="btn-primary flex items-center gap-2">
            <span>+</span> New Chat
          </button>
        </div>

        {loading ? (
          <div className="space-y-3">
            {[1,2,3,4,5].map(i => (
              <div key={i} className="card p-4 animate-pulse">
                <div className="h-4 bg-white/5 rounded w-1/3 mb-2" />
                <div className="h-3 bg-white/5 rounded w-1/5" />
              </div>
            ))}
          </div>
        ) : sessions.length === 0 ? (
          <div className="text-center py-20">
            <div className="text-5xl mb-4">💬</div>
            <h2 className="text-white text-xl font-semibold mb-2">No conversations yet</h2>
            <p className="text-white/40 mb-6">Start a new chat to begin learning</p>
            <button onClick={newChat} className="btn-primary">Start your first chat</button>
          </div>
        ) : (
          <div className="space-y-2">
            {sessions.map(session => (
              <Link
                key={session.id}
                href={`/chat/${session.id}`}
                className="card p-4 flex items-center gap-4 hover:border-white/[0.12] hover:bg-white/[0.02] transition-all duration-200 group"
              >
                <div className="w-10 h-10 rounded-xl bg-brand-500/15 border border-brand-500/20 flex items-center justify-center flex-shrink-0">
                  <span className="text-lg">💬</span>
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-white font-medium text-sm mb-0.5 truncate">{session.title}</div>
                  <div className="text-white/30 text-xs flex items-center gap-2">
                    <span>{new Date(session.created_at).toLocaleDateString()}</span>
                    {session.subject && (
                      <><span>·</span><span className="badge bg-brand-500/15 text-brand-400 border-brand-500/20 border">{session.subject}</span></>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                  <span className="text-white/30 text-xs">{new Date(session.updated_at).toLocaleDateString()}</span>
                  <button
                    onClick={(e) => deleteSession(session.id, e)}
                    className="p-1.5 rounded-lg hover:bg-red-500/15 text-white/30 hover:text-red-400 transition-colors"
                  >
                    <TrashIcon />
                  </button>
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
