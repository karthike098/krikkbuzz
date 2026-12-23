import { useState, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import { Database, Send, Sparkles } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type { MatchDetail, MatchSummary } from '../shared/types.ts';

interface AskMessage {
  id: string;
  role: 'user' | 'assistant' | 'error';
  text: string;
  snapshot?: {
    score: string;
    overs: string;
    runRate: string;
    ballsAnalyzed: number;
  };
}

interface AskAiPanelProps {
  match: MatchDetail | MatchSummary;
}

const SUGGESTIONS = [
  'Who is the top scorer?',
  'What is the current run rate?',
  'Who is likely to win based on current data?',
  'How many runs are required?',
  'Who is the leading wicket-taker?',
];

export function AskAiPanel({ match }: AskAiPanelProps) {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<AskMessage[]>([]);
  const detail = 'topScorer' in match ? match : null;

  async function ask(text: string) {
    const trimmed = text.trim();
    if (!trimmed || loading) return;

    const userMsg: AskMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: trimmed,
    };
    setMessages((prev) => [...prev, userMsg]);
    setQuestion('');
    setLoading(true);

    try {
      const res = await apiFetch<{
        answer: string;
        snapshot: AskMessage['snapshot'];
      }>(`/api/matches/${match.id}/ask`, {
        method: 'POST',
        body: JSON.stringify({ question: trimmed }),
      });

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: res.answer,
          snapshot: res.snapshot,
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'error',
          text:
            err instanceof Error
              ? err.message
              : 'KRIK AI could not reach the match server. Please try again.',
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void ask(question);
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="grid gap-6 lg:grid-cols-12 items-start"
    >
      {/* Left: Futuristic KRIK AI Identity & Suggestions */}
      <div className="lg:col-span-4 glass-card rounded-2xl overflow-hidden">
        <div className="relative h-44 bg-[#080D14]">
          <img
            src="/src/assets/images/ai_cricket_analytics_1797837632262.jpg"
            alt="KRIK AI match intelligence pitch"
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover opacity-80"
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).style.display = 'none';
            }}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0F1724] via-[#0F1724]/30 to-transparent" />
          <div className="absolute bottom-4 left-5 flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#38BDF8]/20 border border-[#38BDF8]/55 text-[#38BDF8] glow-blue">
              <Sparkles className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="font-display text-3xl font-bold text-white leading-none">KRIK AI</h2>
              <p className="text-xs font-medium text-[#38BDF8]">Your Cricket Brain</p>
            </div>
          </div>
        </div>

        <div className="p-5 sm:p-6">
          <p className="text-sm text-slate-300 leading-relaxed">
            Ask anything about <strong className="text-white">{match.title}</strong>. Every answer
            separates <span className="text-[#38BDF8]">AI-generated insight</span> from{' '}
            <span className="text-[#B7FF3C]">verified database stats</span>.
          </p>

          <div className="mt-5 space-y-2">
            <div className="text-xs font-medium text-slate-400">Suggested questions</div>
            {SUGGESTIONS.map((q) => (
              <button
                key={q}
                type="button"
                disabled={loading}
                onClick={() => ask(q)}
                className="w-full rounded-xl border border-white/[0.08] bg-[#080D14]/80 px-3.5 py-2.5 text-left text-xs font-medium text-slate-200 hover:border-[#38BDF8]/55 hover:text-[#93DBFD] disabled:opacity-50 transition-colors cursor-pointer"
              >
                {q}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Right: AI Chat Stream */}
      <div className="lg:col-span-8 glass-card flex flex-col rounded-2xl min-h-[560px] overflow-hidden">
        {/* Verified Match Stats Header Strip */}
        <div className="border-b border-white/[0.08] bg-[#090F18]/85 px-6 py-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#B7FF3C]">
              <Database className="h-3.5 w-3.5" aria-hidden="true" />
              Verified Match Stats · {match.title}
            </div>
            <div className="font-mono-tabular text-xs font-bold text-white">
              {match.runs}/{match.wickets} ({match.overs} ov) · CRR {match.runRate}
            </div>
          </div>

          {detail && (
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-400">
              <span>
                Top Scorer:{' '}
                <strong className="text-slate-100">
                  {detail.topScorer
                    ? `${detail.topScorer.name} ${detail.topScorer.runs}(${detail.topScorer.balls})`
                    : 'No balls yet'}
                </strong>
              </span>
              <span>
                Top Bowler:{' '}
                <strong className="text-slate-100">
                  {detail.leadingWicketTaker
                    ? `${detail.leadingWicketTaker.name} ${detail.leadingWicketTaker.wickets}-${detail.leadingWicketTaker.runsConceded}`
                    : 'No wickets yet'}
                </strong>
              </span>
              <span>
                Crease:{' '}
                <strong className="text-slate-100">
                  {match.striker}*, {match.nonStriker}
                </strong>
              </span>
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {messages.length === 0 ? (
            <div className="flex h-full min-h-[300px] flex-col items-center justify-center text-center max-w-md mx-auto">
              <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#38BDF8]/12 border border-[#38BDF8]/35 text-[#38BDF8] glow-blue mb-4">
                <Sparkles className="h-7 w-7" aria-hidden="true" />
              </span>
              <p className="font-display text-3xl font-bold text-white">
                Ask KRIK AI anything
              </p>
              <p className="mt-1.5 text-sm text-slate-400">
                Instant analysis backed by live PostgreSQL match records — never invented stats.
              </p>
            </div>
          ) : (
            messages.map((msg) => (
              <motion.div
                key={msg.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22 }}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-3.5 text-sm leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-[#B7FF3C]/16 border border-[#B7FF3C]/40 text-white'
                      : msg.role === 'error'
                        ? 'bg-[#F43F5E]/12 border border-[#F43F5E]/40 text-[#FDA4AF]'
                        : 'bg-[#0B121C] border border-[#38BDF8]/25 text-slate-100'
                  }`}
                >
                  {msg.role === 'assistant' && (
                    <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-[#38BDF8]">
                      <Sparkles className="h-3 w-3" aria-hidden="true" />
                      AI-Generated Insight
                    </div>
                  )}
                  <p className="whitespace-pre-wrap">{msg.text}</p>
                  {msg.snapshot && (
                    <div className="mt-2.5 pt-2 border-t border-white/[0.08] font-mono-tabular text-[11px] text-[#B7FF3C]/90 flex flex-wrap items-center gap-2">
                      <Database className="h-3 w-3" aria-hidden="true" />
                      <span>
                        Verified: {msg.snapshot.score} ({msg.snapshot.overs} ov) · CRR{' '}
                        {msg.snapshot.runRate} · {msg.snapshot.ballsAnalyzed} balls
                      </span>
                    </div>
                  )}
                </div>
              </motion.div>
            ))
          )}

          {/* Animated Typing Dots */}
          {loading && (
            <div className="flex justify-start">
              <div className="inline-flex items-center gap-1.5 rounded-2xl border border-[#38BDF8]/30 bg-[#0B121C] px-4 py-3 text-xs text-[#38BDF8]">
                <Sparkles className="h-3.5 w-3.5 mr-1" aria-hidden="true" />
                <span>Analyzing match data</span>
                <span className="inline-flex gap-1 ml-1">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#38BDF8] animate-bounce [animation-delay:0ms]" />
                  <span className="h-1.5 w-1.5 rounded-full bg-[#38BDF8] animate-bounce [animation-delay:120ms]" />
                  <span className="h-1.5 w-1.5 rounded-full bg-[#38BDF8] animate-bounce [animation-delay:240ms]" />
                </span>
              </div>
            </div>
          )}
        </div>

        <form onSubmit={handleSubmit} className="border-t border-white/[0.08] p-4 bg-[#090F18]/65">
          <div className="flex items-center gap-2.5">
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              maxLength={400}
              placeholder="Ask KRIK AI about the live match..."
              className="flex-1 rounded-xl border border-white/12 bg-[#080D14] px-4 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-[#38BDF8] focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading || !question.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#B7FF3C] px-5 py-2.5 text-sm font-bold text-[#081204] hover:bg-[#c8ff68] disabled:opacity-50 transition-colors cursor-pointer shrink-0 glow-lime"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              Ask
            </button>
          </div>
        </form>
      </div>
    </motion.div>
  );
}
