'use client';
import { useEffect, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import AuthGuard from '../../../components/layout/AuthGuard';
import { chatApi } from '../../../lib/api';
import { ChatMessage } from '../../../types';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

export default function ChatSessionPage() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const router = useRouter();

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [sessionTitle, setSessionTitle] = useState('Chat');
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [loading, setLoading] = useState(true);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    chatApi.getSession(sessionId)
      .then(({ session, messages }) => {
        setSessionTitle(session.title);
        setMessages(messages);
        console.log('[Chat] Session loaded:', session.title, '| Messages:', messages.length);
      })
      .catch(() => router.replace('/chat'))
      .finally(() => setLoading(false));
  }, [sessionId, router]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamingText]);

  const sendMessage = async () => {
    const text = input.trim();
    if (!text || streaming) return;

    setInput('');
    setStreaming(true);
    setStreamingText('');

    console.log('[Chat] User:', text);

    const userMsg: ChatMessage = {
      id: Date.now().toString(),
      session_id: sessionId,
      role: 'user',
      content: text,
      created_at: new Date().toISOString(),
    };
    setMessages(prev => [...prev, userMsg]);

    let accumulated = '';
    await chatApi.sendMessage(
      sessionId,
      text,
      (delta) => {
        accumulated += delta;
        setStreamingText(accumulated);
        process.stdout?.write?.(delta); // terminal output if available
      },
      () => {
        console.log('\n[Chat] AI response complete:\n', accumulated);
        const aiMsg: ChatMessage = {
          id: (Date.now() + 1).toString(),
          session_id: sessionId,
          role: 'assistant',
          content: accumulated,
          created_at: new Date().toISOString(),
        };
        setMessages(prev => [...prev, aiMsg]);
        setStreamingText('');
        setStreaming(false);
      },
      (err) => {
        console.error('[Chat] Error:', err);
        setStreaming(false);
        setStreamingText('');
      }
    );
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const adjustTextarea = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInput(e.target.value);
    const el = e.target;
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 160) + 'px';
  };

  return (
    <AuthGuard>
      <div className="flex flex-col h-screen">
        {/* Header */}
        <div className="flex items-center gap-3 px-6 py-4 border-b border-white/[0.06] bg-surface-900/50 backdrop-blur-sm">
          <button onClick={() => router.push('/history')} className="text-white/40 hover:text-white transition-colors p-1">
            <BackIcon />
          </button>
          <div className="flex-1 min-w-0">
            <h1 className="text-white font-semibold text-sm truncate">{sessionTitle}</h1>
          </div>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-6 py-6 space-y-6">
          {loading ? (
            <div className="flex justify-center pt-12">
              <div className="w-6 h-6 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" />
            </div>
          ) : messages.length === 0 && !streaming ? (
            <div className="text-center pt-20 animate-fade-in">
              <div className="text-5xl mb-4">🧑‍🏫</div>
              <h2 className="text-white text-xl font-semibold mb-2">How can I help you learn?</h2>
              <p className="text-white/40 text-sm max-w-sm mx-auto">Ask me anything — math, science, history, coding, languages, or any other topic you'd like to master.</p>
              <div className="mt-6 flex flex-wrap justify-center gap-2">
                {['Explain quantum physics simply', 'Help me with Python loops', 'Teach me Spanish basics'].map(s => (
                  <button key={s} onClick={() => setInput(s)} className="px-3 py-1.5 rounded-lg bg-white/[0.05] border border-white/[0.08] text-white/60 text-xs hover:bg-white/[0.08] hover:text-white transition-all">
                    {s}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              {messages.map((msg) => (
                <MessageBubble key={msg.id} message={msg} />
              ))}
              {streaming && (
                <div className="flex gap-3 animate-fade-in">
                  <div className="w-8 h-8 rounded-full bg-brand-500/20 border border-brand-500/30 flex items-center justify-center flex-shrink-0 mt-0.5">
                    <span className="text-sm">🤖</span>
                  </div>
                  <div className="flex-1 max-w-[80%]">
                    <div className="bg-surface-900 border border-white/[0.07] rounded-2xl rounded-tl-sm px-4 py-3">
                      {streamingText ? (
                        <div className="text-white text-sm leading-relaxed">
                          <ReactMarkdown
                            remarkPlugins={[remarkGfm]}
                            components={markdownComponents}
                          >
                            {streamingText}
                          </ReactMarkdown>
                        </div>
                      ) : (
                        <div className="flex gap-1 py-1">
                          <div className="w-1.5 h-1.5 rounded-full bg-white/40 animate-bounce" style={{ animationDelay: '0ms' }} />
                          <div className="w-1.5 h-1.5 rounded-full bg-white/40 animate-bounce" style={{ animationDelay: '150ms' }} />
                          <div className="w-1.5 h-1.5 rounded-full bg-white/40 animate-bounce" style={{ animationDelay: '300ms' }} />
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Input */}
        <div className="px-6 py-4 border-t border-white/[0.06] bg-surface-900/50 backdrop-blur-sm">
          <div className="max-w-3xl mx-auto">
            <div className="flex items-end gap-3 bg-white/[0.04] border border-white/[0.08] rounded-2xl px-4 py-3 focus-within:border-brand-500/40 focus-within:bg-white/[0.06] transition-all">
              <textarea
                ref={inputRef}
                value={input}
                onChange={adjustTextarea}
                onKeyDown={handleKeyDown}
                placeholder="Ask me anything…"
                rows={1}
                disabled={streaming}
                className="flex-1 bg-transparent text-white placeholder:text-white/30 resize-none outline-none text-sm leading-relaxed py-0.5 max-h-40"
              />
              <button
                onClick={sendMessage}
                disabled={!input.trim() || streaming}
                className="w-8 h-8 rounded-xl bg-brand-500 hover:bg-brand-600 disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center transition-all flex-shrink-0"
              >
                {streaming ? (
                  <div className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin" />
                ) : (
                  <SendIcon />
                )}
              </button>
            </div>
            <p className="text-white/20 text-xs mt-2 text-center">Press Enter to send, Shift+Enter for new line</p>
          </div>
        </div>
      </div>
    </AuthGuard>
  );
}

// ── Markdown components with white text ──────────────────────
const markdownComponents = {
  p: ({ children }: any) => <p className="text-white text-sm leading-relaxed mb-2 last:mb-0">{children}</p>,
  h1: ({ children }: any) => <h1 className="text-white font-bold text-lg mb-2 mt-3">{children}</h1>,
  h2: ({ children }: any) => <h2 className="text-white font-bold text-base mb-2 mt-3">{children}</h2>,
  h3: ({ children }: any) => <h3 className="text-white font-semibold text-sm mb-1 mt-2">{children}</h3>,
  ul: ({ children }: any) => <ul className="text-white text-sm list-disc list-inside mb-2 space-y-1">{children}</ul>,
  ol: ({ children }: any) => <ol className="text-white text-sm list-decimal list-inside mb-2 space-y-1">{children}</ol>,
  li: ({ children }: any) => <li className="text-white/90 text-sm">{children}</li>,
  strong: ({ children }: any) => <strong className="text-white font-semibold">{children}</strong>,
  em: ({ children }: any) => <em className="text-white/80 italic">{children}</em>,
  code: ({ inline, children }: any) =>
    inline
      ? <code className="text-brand-300 bg-brand-500/10 px-1.5 py-0.5 rounded text-xs font-mono">{children}</code>
      : <pre className="bg-black/40 border border-white/10 rounded-xl p-3 overflow-x-auto my-2"><code className="text-green-300 text-xs font-mono">{children}</code></pre>,
  blockquote: ({ children }: any) => <blockquote className="border-l-2 border-brand-500/50 pl-3 text-white/70 italic my-2">{children}</blockquote>,
  a: ({ href, children }: any) => <a href={href} target="_blank" rel="noopener noreferrer" className="text-brand-400 underline hover:text-brand-300">{children}</a>,
};

function MessageBubble({ message }: { message: ChatMessage }) {
  const isUser = message.role === 'user';
  return (
    <div className={`flex gap-3 ${isUser ? 'flex-row-reverse' : ''} animate-fade-in`}>
      <div className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5 text-sm
        ${isUser ? 'bg-brand-500/30 border border-brand-500/40' : 'bg-surface-800 border border-white/[0.07]'}`}>
        {isUser ? '👤' : '🤖'}
      </div>
      <div className={`max-w-[80%] ${isUser ? 'items-end' : 'items-start'} flex flex-col`}>
        <div className={`px-4 py-3 rounded-2xl ${isUser
          ? 'bg-brand-500/20 border border-brand-500/25 rounded-tr-sm'
          : 'bg-surface-900 border border-white/[0.07] rounded-tl-sm'
        }`}>
          {isUser ? (
            <p className="text-white text-sm leading-relaxed whitespace-pre-wrap">{message.content}</p>
          ) : (
            <div className="text-sm">
              <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                components={markdownComponents}
              >
                {message.content}
              </ReactMarkdown>
            </div>
          )}
        </div>
        <span className="text-white/20 text-xs mt-1 px-1">
          {new Date(message.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
        </span>
      </div>
    </div>
  );
}

function SendIcon() {
  return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>;
}
function BackIcon() {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6"/></svg>;
}