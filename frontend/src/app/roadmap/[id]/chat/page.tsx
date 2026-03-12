'use client';
import { useEffect, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import AuthGuard from '../../../../components/layout/AuthGuard';
import { roadmapApi } from '../../../../lib/api';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import Link from 'next/link';

export default function RoadmapChatPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [messages, setMessages] = useState<any[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [goalTitle, setGoalTitle] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    Promise.all([
      roadmapApi.getChat(id),
      roadmapApi.get(id),
    ]).then(([{ messages }, { roadmap }]) => {
      setMessages(messages);
      setGoalTitle(roadmap.goal);
    }).catch(() => router.replace('/roadmap'))
      .finally(() => setLoading(false));
  }, [id, router]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const send = async () => {
    const text = input.trim();
    if (!text || sending) return;
    setInput('');
    setSending(true);

    const userMsg = { id: Date.now(), role: 'user', content: text, created_at: new Date().toISOString() };
    setMessages(prev => [...prev, userMsg]);

    try {
      const { message } = await roadmapApi.sendChat(id, text);
      setMessages(prev => [...prev, { id: Date.now() + 1, role: 'assistant', content: message, created_at: new Date().toISOString() }]);
    } catch (e: any) {
      setMessages(prev => [...prev, { id: Date.now() + 1, role: 'assistant', content: '⚠️ Sorry, something went wrong. Please try again.', created_at: new Date().toISOString() }]);
    } finally {
      setSending(false);
    }
  };

  const handleKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
  };

  return (
    <AuthGuard>
      <div className="flex flex-col h-screen">
        <div className="flex items-center gap-3 px-6 py-4 border-b border-white/[0.06]">
          <Link href={`/roadmap/${id}`} className="text-white/40 hover:text-white transition-colors">
            <BackIcon />
          </Link>
          <div>
            <div className="text-white font-semibold text-sm">Roadmap Assistant</div>
            <div className="text-white/30 text-xs truncate max-w-xs">{goalTitle}</div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-6 space-y-5">
          {loading ? (
            <div className="flex justify-center pt-12">
              <div className="w-6 h-6 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" />
            </div>
          ) : (
            <>
              {messages.map(msg => (
                <div key={msg.id} className={`flex gap-3 ${msg.role === 'user' ? 'flex-row-reverse' : ''} animate-fade-in`}>
                  <div className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 text-sm mt-0.5
                    ${msg.role === 'user' ? 'bg-brand-500/30' : 'bg-emerald-500/20 border border-emerald-500/30'}`}>
                    {msg.role === 'user' ? '👤' : '🗺️'}
                  </div>
                  <div className={`max-w-[80%] px-4 py-3 rounded-2xl
                    ${msg.role === 'user'
                      ? 'bg-brand-500/20 border border-brand-500/25 rounded-tr-sm text-white text-sm'
                      : 'bg-surface-900 border border-white/[0.07] rounded-tl-sm'
                    }`}>
                    {msg.role === 'user' ? (
                      <p className="text-sm">{msg.content}</p>
                    ) : (
                      <div className="prose-ai text-sm">
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.content}</ReactMarkdown>
                      </div>
                    )}
                  </div>
                </div>
              ))}
              {sending && (
                <div className="flex gap-3">
                  <div className="w-8 h-8 rounded-full bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-sm">🗺️</div>
                  <div className="bg-surface-900 border border-white/[0.07] rounded-2xl rounded-tl-sm px-4 py-3">
                    <div className="flex gap-1">
                      {[0,150,300].map(d => (
                        <div key={d} className="w-1.5 h-1.5 rounded-full bg-white/40 animate-bounce" style={{ animationDelay: `${d}ms` }} />
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
          <div ref={bottomRef} />
        </div>

        <div className="px-6 py-4 border-t border-white/[0.06]">
          <div className="flex gap-3">
            <textarea
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={handleKey}
              placeholder="Ask about your roadmap, request changes, get study tips…"
              rows={1}
              className="input flex-1 resize-none py-2.5"
              style={{ minHeight: '42px' }}
            />
            <button onClick={send} disabled={!input.trim() || sending} className="btn-primary px-4">
              {sending ? <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> : <SendIcon />}
            </button>
          </div>
        </div>
      </div>
    </AuthGuard>
  );
}

function SendIcon() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>;
}
function BackIcon() {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6"/></svg>;
}
