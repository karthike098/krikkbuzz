import { useEffect, useRef, useState, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import { MessageSquare, Send, ShieldCheck, Trash2, Users } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type { AuthUser, ChatMessageRecord } from '../shared/types.ts';

interface ChatPanelProps {
  matchId: string;
  matchTitle: string;
  onlineCount?: number;
  messages: ChatMessageRecord[];
  user: AuthUser | null;
  onRequireAuth: () => void;
  onMessageSent: (msg: ChatMessageRecord) => void;
  onMessageDeleted: (id: number) => void;
  compact?: boolean;
}

const REACTIONS = ['🏏', '🔥', '👏', '😮'];

export function ChatPanel({
  matchId,
  matchTitle,
  onlineCount = 0,
  messages,
  user,
  onRequireAuth,
  onMessageSent,
  onMessageDeleted,
  compact = false,
}: ChatPanelProps) {
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reactions, setReactions] = useState<Record<string, number>>({});
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  function toggleReaction(msgId: number, emoji: string) {
    const key = `${msgId}-${emoji}`;
    setReactions((prev) => ({ ...prev, [key]: (prev[key] ?? 0) + 1 }));
  }

  async function handleSend(e: FormEvent) {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    const text = input.trim();
    if (!text) return;

    setError(null);
    setSending(true);
    try {
      const res = await apiFetch<{ message: ChatMessageRecord }>(
        `/api/matches/${matchId}/chat`,
        {
          method: 'POST',
          body: JSON.stringify({ message: text }),
        },
        { requireToken: true },
      );
      setInput('');
      onMessageSent(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      setSending(false);
    }
  }

  async function handleDelete(msgId: number) {
    try {
      await apiFetch(
        `/api/matches/${matchId}/chat/${msgId}`,
        { method: 'DELETE' },
        { requireToken: true },
      );
      onMessageDeleted(msgId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete message.');
    }
  }

  return (
    <div className="glass-card flex flex-col rounded-2xl overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] px-5 py-4 bg-[#090F18]/80">
        <div>
          <h2 className="font-display text-2xl font-bold text-white flex items-center gap-2 leading-none">
            <MessageSquare className="h-5 w-5 text-[#B7FF3C]" aria-hidden="true" />
            Fan Zone
          </h2>
          <p className="mt-1 text-xs text-slate-400 flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-[#38BDF8]" aria-hidden="true" />
            <span>AI moderation active · Max 5 msgs / 10s</span>
          </p>
        </div>

        <div className="inline-flex items-center gap-1.5 font-mono-tabular text-xs text-[#B7FF3C] font-semibold">
          <Users className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{onlineCount} online</span>
        </div>
      </div>

      <div className={`overflow-y-auto px-5 py-4 space-y-3.5 ${compact ? 'h-64' : 'h-[450px]'}`}>
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <MessageSquare className="h-8 w-8 text-slate-700 mb-2" aria-hidden="true" />
            <p className="text-sm font-semibold text-slate-200">No messages yet</p>
            <p className="mt-1 text-xs text-slate-500">
              Kick off the live match chat for {matchTitle}.
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            const isMine = user?.id === msg.userId;
            return (
              <motion.div
                key={msg.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2 }}
                className="group flex items-start gap-3"
              >
                <span
                  className={`mt-0.5 flex h-8 w-8 items-center justify-center rounded-full border text-xs font-bold shrink-0 ${
                    msg.userRole === 'admin'
                      ? 'bg-[#B7FF3C]/20 border-[#B7FF3C]/45 text-[#B7FF3C]'
                      : isMine
                        ? 'bg-[#38BDF8]/20 border-[#38BDF8]/45 text-[#38BDF8]'
                        : 'bg-white/[0.06] border-white/12 text-slate-200'
                  }`}
                >
                  {msg.userName.charAt(0).toUpperCase()}
                </span>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs min-w-0">
                      <span
                        className={`font-semibold truncate ${
                          msg.userRole === 'admin'
                            ? 'text-[#B7FF3C]'
                            : isMine
                              ? 'text-[#38BDF8]'
                              : 'text-white'
                        }`}
                      >
                        {msg.userName}
                      </span>
                      {msg.userRole === 'admin' && (
                        <span className="text-[10px] font-semibold text-[#B7FF3C]/85">Admin</span>
                      )}
                      <span className="font-mono-tabular text-[10px] text-slate-500 shrink-0">
                        {new Date(msg.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>

                    {user?.role === 'admin' && (
                      <button
                        type="button"
                        onClick={() => handleDelete(msg.id)}
                        aria-label="Delete message"
                        className="opacity-0 group-hover:opacity-100 rounded p-1 text-slate-500 hover:bg-[#F43F5E]/15 hover:text-[#FDA4AF] transition-opacity cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  <p className="mt-1 text-sm text-slate-200 break-words leading-relaxed">
                    {msg.message}
                  </p>

                  {/* Interactive Emoji Reactions */}
                  {!compact && (
                    <div className="mt-1.5 flex items-center gap-1.5">
                      {REACTIONS.map((emoji) => {
                        const count = reactions[`${msg.id}-${emoji}`] ?? 0;
                        return (
                          <button
                            key={emoji}
                            type="button"
                            onClick={() => toggleReaction(msg.id, emoji)}
                            className={`rounded-md border px-1.5 py-0.5 text-[11px] transition-colors cursor-pointer ${
                              count > 0
                                ? 'border-[#B7FF3C]/40 bg-[#B7FF3C]/12 text-white'
                                : 'border-transparent text-slate-500 hover:border-white/12 hover:bg-white/[0.04] hover:text-slate-200 opacity-60 group-hover:opacity-100'
                            }`}
                          >
                            {emoji}
                            {count > 0 && (
                              <span className="ml-1 font-mono-tabular text-[10px]">{count}</span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </motion.div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      <form onSubmit={handleSend} className="border-t border-white/[0.08] p-4 bg-[#090F18]/60">
        {error && (
          <div className="mb-2.5 rounded-lg border border-[#F43F5E]/40 bg-[#F43F5E]/10 px-3 py-2 text-xs text-[#FDA4AF]">
            {error}
          </div>
        )}
        {user ? (
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              maxLength={400}
              placeholder="React to the latest ball..."
              className="flex-1 rounded-xl border border-white/12 bg-[#080D14] px-4 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-[#B7FF3C] focus:outline-none"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              aria-label="Send chat message"
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#B7FF3C] px-4 text-xs font-bold text-[#081204] hover:bg-[#c8ff68] disabled:opacity-50 transition-colors cursor-pointer shrink-0"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              Send
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onRequireAuth}
            className="w-full rounded-xl border border-[#B7FF3C]/35 bg-[#B7FF3C]/10 px-4 py-2.5 text-sm font-semibold text-[#B7FF3C] hover:bg-[#B7FF3C]/18 transition-colors cursor-pointer"
          >
            Sign in to join the Fan Zone chat
          </button>
        )}
      </form>
    </div>
  );
}
